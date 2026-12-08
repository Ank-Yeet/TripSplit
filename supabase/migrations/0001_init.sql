-- TripSplit schema, RLS, RPCs and realtime. Paste into Supabase → SQL Editor → Run.
create extension if not exists pgcrypto;

create type trip_status as enum ('active','closed');
create type member_role as enum ('admin','member');
create type travel_mode as enum ('car','bus','train','flight','bike','walk');
create type expense_category as enum ('stay','food','transport','activities','shopping','other');
create type expense_scope as enum ('ALL_ACTIVE','CUSTOM');
create type split_type as enum ('equal','exact','shares');

create table trips (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  start_date date not null, end_date date not null check (end_date >= start_date),
  base_currency char(3) not null default 'INR',
  timezone text not null default 'Asia/Kolkata',
  status trip_status not null default 'active',
  join_code text not null unique,
  created_by uuid not null references auth.users(id),
  closed_at timestamptz,
  version int not null default 1,
  created_at timestamptz not null default now()
);

create table members (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips(id) on delete cascade,
  user_id uuid references auth.users(id),
  display_name text not null,
  role member_role not null default 'member',
  joined_at timestamptz not null default now(),
  left_at timestamptz,
  upi_id text,
  version int not null default 1,
  unique (trip_id, user_id),
  check (left_at is null or left_at > joined_at)
);

create table stops (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips(id) on delete cascade,
  name text not null,
  position text not null,
  lat double precision, lng double precision,
  arrive_at timestamptz, depart_at timestamptz,
  stay_minutes int,
  notes text,
  version int not null default 1,
  created_at timestamptz not null default now()
);
create index on stops (trip_id, position, id);

create table legs (
  trip_id uuid not null references trips(id) on delete cascade,
  from_stop uuid not null references stops(id) on delete cascade,
  to_stop uuid not null references stops(id) on delete cascade,
  mode travel_mode not null,
  notes text,
  updated_at timestamptz not null default now(),
  primary key (from_stop, to_stop)
);

create table expenses (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips(id) on delete cascade,
  title text not null,
  amount_paise bigint not null check (amount_paise > 0),
  category expense_category not null,
  spent_at timestamptz not null default now(),
  paid_by uuid not null references members(id),
  scope expense_scope not null default 'ALL_ACTIVE',
  split split_type not null default 'equal',
  is_fixed boolean not null default false,
  stop_id uuid references stops(id) on delete set null,
  created_by uuid not null references members(id),
  version int not null default 1,
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index on expenses (trip_id, spent_at);

create table expense_participants (
  expense_id uuid not null references expenses(id) on delete cascade,
  member_id uuid not null references members(id),
  exact_paise bigint,
  weight int,
  admin_override boolean not null default false,
  primary key (expense_id, member_id)
);

create table settlements_paid (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips(id) on delete cascade,
  from_member uuid not null references members(id),
  to_member uuid not null references members(id),
  amount_paise bigint not null check (amount_paise > 0),
  paid_at timestamptz not null default now()
);

create table activity (
  id bigserial primary key,
  trip_id uuid not null references trips(id) on delete cascade,
  actor uuid references members(id),
  kind text not null,
  payload jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index on activity (trip_id, id desc);

-- Realtime postgres_changes filters on trip_id need it present in old records for deletes.
alter table expense_participants add column trip_id uuid references trips(id) on delete cascade;
create index on expense_participants (trip_id);
alter table stops replica identity full;
alter table legs replica identity full;
alter table expense_participants replica identity full;
alter table members replica identity full;

-- ---------------------------------------------------------------- helpers
create or replace function is_trip_member(t uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from members where trip_id = t and user_id = auth.uid());
$$;

create or replace function is_trip_admin(t uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from members where trip_id = t and user_id = auth.uid() and role = 'admin');
$$;

create or replace function trip_is_active(t uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from trips where id = t and status = 'active');
$$;

create or replace function my_member_id(t uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select id from members where trip_id = t and user_id = auth.uid();
$$;

create or replace function gen_join_code() returns text
language plpgsql volatile as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; -- no 0/O/1/I
  code text;
begin
  loop
    code := '';
    for i in 1..6 loop
      code := code || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    end loop;
    exit when not exists (select 1 from trips where join_code = code);
  end loop;
  return code;
end $$;

-- Non-admins may not change role / membership window on any member row (including their own).
create or replace function members_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- join_trip() claims placeholders on the joiner's behalf.
  if current_setting('tripsplit.claiming', true) = 'on' then return new; end if;
  if not is_trip_admin(new.trip_id) then
    if new.role is distinct from old.role or new.joined_at is distinct from old.joined_at
       or new.left_at is distinct from old.left_at or new.user_id is distinct from old.user_id then
      raise exception 'Only an admin can change roles or membership dates' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;
create trigger members_guard before update on members for each row
  when (auth.uid() is not null) execute function members_guard();

-- Keep expense_participants.trip_id in sync.
create or replace function ep_fill_trip() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  select trip_id into new.trip_id from expenses where id = new.expense_id;
  return new;
end $$;
create trigger ep_fill_trip before insert on expense_participants for each row execute function ep_fill_trip();

-- ---------------------------------------------------------------- RPCs
create or replace function create_trip(
  p_name text, p_start date, p_end date, p_currency text, p_timezone text,
  p_origin text, p_destination text, p_display_name text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  t uuid; s1 uuid; s2 uuid;
  tz text := coalesce(nullif(p_timezone, ''), 'Asia/Kolkata');
  start_ts timestamptz := (p_start::timestamp at time zone coalesce(nullif(p_timezone, ''), 'Asia/Kolkata'));
begin
  if auth.uid() is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if coalesce(trim(p_display_name), '') = '' then raise exception 'Display name required' using errcode = '22023'; end if;
  insert into trips (name, start_date, end_date, base_currency, timezone, join_code, created_by)
  values (trim(p_name), p_start, p_end, upper(coalesce(nullif(p_currency, ''), 'INR')), tz, gen_join_code(), auth.uid())
  returning id into t;
  -- Creator is active from the trip start (local midnight); if that is still in the future, from now.
  insert into members (trip_id, user_id, display_name, role, joined_at)
  values (t, auth.uid(), trim(p_display_name), 'admin', least(start_ts, now()));
  if coalesce(trim(p_origin), '') <> '' then
    insert into stops (trip_id, name, position) values (t, trim(p_origin), 'a0') returning id into s1;
  end if;
  if coalesce(trim(p_destination), '') <> '' then
    insert into stops (trip_id, name, position) values (t, trim(p_destination), 'a1') returning id into s2;
  end if;
  insert into activity (trip_id, actor, kind, payload)
  values (t, my_member_id(t), 'trip.created', jsonb_build_object('name', p_name));
  return t;
end $$;

create or replace function join_trip(code text, display_name text)
returns table (trip_id uuid, member_id uuid, joined_at timestamptz, start_date date, timezone text, already_member boolean)
language plpgsql security definer set search_path = public as $$
declare
  t trips%rowtype;
  m members%rowtype;
begin
  if auth.uid() is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  select * into t from trips where join_code = upper(trim(code));
  if not found then raise exception 'No trip with that code' using errcode = 'P0002'; end if;

  select * into m from members where members.trip_id = t.id and user_id = auth.uid();
  if found then
    return query select t.id, m.id, m.joined_at, t.start_date, t.timezone, true;
    return;
  end if;
  if t.status = 'closed' then raise exception 'This trip is closed' using errcode = 'P0001'; end if;

  -- Claim an unclaimed placeholder with the same name (admin pre-added them with a join time).
  select * into m from members
   where members.trip_id = t.id and user_id is null and lower(members.display_name) = lower(trim(join_trip.display_name))
   order by members.joined_at limit 1;
  if found then
    perform set_config('tripsplit.claiming', 'on', true);
    update members set user_id = auth.uid(), version = version + 1 where id = m.id;
    perform set_config('tripsplit.claiming', 'off', true);
    insert into activity (trip_id, actor, kind, payload)
    values (t.id, m.id, 'member.claimed', jsonb_build_object('name', m.display_name));
    return query select t.id, m.id, m.joined_at, t.start_date, t.timezone, false;
    return;
  end if;

  insert into members (trip_id, user_id, display_name, role, joined_at)
  values (t.id, auth.uid(), trim(join_trip.display_name), 'member', now())
  returning * into m;
  insert into activity (trip_id, actor, kind, payload)
  values (t.id, m.id, 'member.joined', jsonb_build_object('name', m.display_name));
  return query select t.id, m.id, m.joined_at, t.start_date, t.timezone, false;
end $$;

grant execute on function create_trip(text, date, date, text, text, text, text, text) to authenticated;
grant execute on function join_trip(text, text) to authenticated;

-- ---------------------------------------------------------------- RLS
alter table trips enable row level security;
alter table members enable row level security;
alter table stops enable row level security;
alter table legs enable row level security;
alter table expenses enable row level security;
alter table expense_participants enable row level security;
alter table settlements_paid enable row level security;
alter table activity enable row level security;

-- trips: created only through create_trip(); members read; admins update.
create policy trips_select on trips for select using (is_trip_member(id));
create policy trips_update on trips for update using (is_trip_admin(id)) with check (is_trip_admin(id));
create policy trips_delete on trips for delete using (is_trip_admin(id));

-- members: members read; admins add placeholders and edit anyone; people edit their own row (guard trigger limits fields).
create policy members_select on members for select using (is_trip_member(trip_id));
create policy members_insert on members for insert
  with check (is_trip_admin(trip_id) and trip_is_active(trip_id) and user_id is null);
create policy members_update on members for update
  using (is_trip_admin(trip_id) or user_id = auth.uid())
  with check (is_trip_admin(trip_id) or user_id = auth.uid());

-- route: any member while the trip is active.
create policy stops_select on stops for select using (is_trip_member(trip_id));
create policy stops_write on stops for all
  using (is_trip_member(trip_id) and trip_is_active(trip_id))
  with check (is_trip_member(trip_id) and trip_is_active(trip_id));
create policy legs_select on legs for select using (is_trip_member(trip_id));
create policy legs_write on legs for all
  using (is_trip_member(trip_id) and trip_is_active(trip_id))
  with check (is_trip_member(trip_id) and trip_is_active(trip_id));

-- expenses: members add (as themselves; admins may record for anyone); owner or admin edits/deletes.
create policy expenses_select on expenses for select using (is_trip_member(trip_id));
create policy expenses_insert on expenses for insert with check (
  is_trip_member(trip_id) and trip_is_active(trip_id)
  and (created_by = my_member_id(trip_id) or is_trip_admin(trip_id)));
create policy expenses_update on expenses for update
  using (trip_is_active(trip_id) and (is_trip_admin(trip_id) or created_by = my_member_id(trip_id)))
  with check (trip_is_active(trip_id) and (is_trip_admin(trip_id) or created_by = my_member_id(trip_id)));

create or replace function can_edit_expense(e uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from expenses x
    where x.id = e and trip_is_active(x.trip_id)
      and (is_trip_admin(x.trip_id) or x.created_by = my_member_id(x.trip_id)));
$$;
create policy ep_select on expense_participants for select using (
  exists (select 1 from expenses x where x.id = expense_id and is_trip_member(x.trip_id)));
create policy ep_insert on expense_participants for insert with check (can_edit_expense(expense_id));
create policy ep_delete on expense_participants for delete using (can_edit_expense(expense_id));
create policy ep_update on expense_participants for update using (can_edit_expense(expense_id));

-- settlements: allowed on closed trips too.
create policy sp_select on settlements_paid for select using (is_trip_member(trip_id));
create policy sp_insert on settlements_paid for insert with check (is_trip_member(trip_id));
create policy sp_delete on settlements_paid for delete using (is_trip_member(trip_id));

create policy activity_select on activity for select using (is_trip_member(trip_id));
create policy activity_insert on activity for insert with check (is_trip_member(trip_id));

-- ---------------------------------------------------------------- realtime
alter publication supabase_realtime add table stops, legs, expenses, expense_participants, members, trips, activity, settlements_paid;
