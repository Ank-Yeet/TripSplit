"use server";
import { generateNKeysBetween } from "fractional-indexing";
import { dbFail, fail, getUser, isFail, logActivity, ok, parse, tripCtx } from "./context";
import { conflict } from "./conflict";
import { createTripSchema, displayNameSchema, joinSchema, updateTripSchema } from "@/lib/validation";
import type { ActionResult, MemberRow, TripRow } from "@/lib/types";
import { DEMO_LEGS, DEMO_TRIP_NAME, DEMO_TZ, demoTimeline } from "@/lib/demo-seed";
import { addDays, localDate } from "@/lib/dates";

export async function createTrip(input: unknown): Promise<ActionResult<{ id: string }>> {
  const p = parse(createTripSchema, input);
  if ("error" in p) return p.error;
  const u = await getUser();
  if (isFail(u)) return u;
  const v = p.data;
  const { data, error } = await u.supabase.rpc("create_trip", {
    p_name: v.name, p_start: v.start_date, p_end: v.end_date, p_currency: v.base_currency, p_timezone: v.timezone,
    p_origin: v.origin, p_destination: v.destination, p_display_name: v.display_name,
  });
  if (error) return dbFail(error);
  // The default origin→destination leg starts without a mode ("Choose mode").
  return ok({ id: data as string });
}

export async function joinTrip(input: unknown): Promise<ActionResult<{
  trip_id: string; member_id: string; joined_at: string; start_date: string; timezone: string; already_member: boolean;
}>> {
  const p = parse(joinSchema, input);
  if ("error" in p) return p.error;
  const u = await getUser();
  if (isFail(u)) return u;
  const { data, error } = await u.supabase.rpc("join_trip", { code: p.data.code, display_name: p.data.display_name });
  if (error) return dbFail(error);
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) return fail("NOT_FOUND", "No trip with that code");
  return ok(row);
}

export async function updateTrip(input: unknown): Promise<ActionResult> {
  const p = parse(updateTripSchema, input);
  if ("error" in p) return p.error;
  const ctx = await tripCtx(p.data.trip_id, { requireAdmin: true });
  if (isFail(ctx)) return ctx;
  const { data, error } = await ctx.supabase.from("trips")
    .update({ name: p.data.name, start_date: p.data.start_date, end_date: p.data.end_date, version: p.data.version + 1 })
    .eq("id", ctx.trip.id).eq("version", p.data.version).select("id");
  if (error) return dbFail(error);
  if (!data?.length) return conflict(ctx, ctx.trip.id);
  await logActivity(ctx, "trip.updated", { id: ctx.trip.id, name: p.data.name });
  return ok(null);
}

export async function setTripStatus(tripId: string, status: "active" | "closed"): Promise<ActionResult> {
  const ctx = await tripCtx(tripId, { requireAdmin: true, requireActive: false });
  if (isFail(ctx)) return ctx;
  if (ctx.trip.status === status) return ok(null);
  const { error } = await ctx.supabase.from("trips")
    .update({ status, closed_at: status === "closed" ? new Date().toISOString() : null, version: ctx.trip.version + 1 })
    .eq("id", ctx.trip.id);
  if (error) return dbFail(error);
  await logActivity(ctx, status === "closed" ? "trip.closed" : "trip.reopened", { id: ctx.trip.id });
  return ok(null);
}

/** "Try the demo trip": a private copy of the PS Rajasthan scenario; the visitor plays Aman (admin). */
export async function cloneDemoTrip(displayNameInput: unknown): Promise<ActionResult<{ id: string }>> {
  const dn = displayNameSchema.safeParse(displayNameInput);
  if (!dn.success) return fail("INVALID", "Enter your name first");
  const u = await getUser();
  if (isFail(u)) return u;
  const sb = u.supabase;
  // Today is Day 5 of 6, so the late-joiner story (Neha on Day 4) is already in the past.
  const start = addDays(localDate(Date.now(), DEMO_TZ), -4);
  const T = demoTimeline(start);
  const { data: tripId, error } = await sb.rpc("create_trip", {
    p_name: DEMO_TRIP_NAME, p_start: start, p_end: T.endDate, p_currency: "INR", p_timezone: DEMO_TZ,
    p_origin: "", p_destination: "", p_display_name: "Aman",
  });
  if (error || !tripId) return dbFail(error);
  const id = tripId as string;
  try {
    const must = <R extends { error: unknown }>(r: R) => { if (r.error) throw r.error; return r; };
    const { data: meRow } = must(await sb.from("members").select("*").eq("trip_id", id).eq("user_id", u.user.id).single<MemberRow>());
    const aman = T.members.find((m) => m.key === "aman")!;
    must(await sb.from("members").update({ joined_at: aman.joined_at, upi_id: aman.upi ?? null }).eq("id", meRow!.id));
    const others = T.members.filter((m) => m.key !== "aman");
    const { data: ins } = must(await sb.from("members").insert(others.map((m) => ({
      trip_id: id, user_id: null, display_name: m.name, role: m.role, joined_at: m.joined_at, upi_id: m.upi ?? null,
    }))).select("id, display_name"));
    const memberId: Record<string, string> = { aman: meRow!.id };
    for (const m of others) memberId[m.key] = ins!.find((r) => r.display_name === m.name)!.id;

    const keys = generateNKeysBetween(null, null, T.stops.length);
    const { data: stops } = must(await sb.from("stops").insert(T.stops.map((s, i) => ({
      trip_id: id, name: s.name, position: keys[i], lat: s.lat, lng: s.lng, arrive_at: s.arrive_at, depart_at: s.depart_at,
      notes: s.notes ?? null,
    }))).select("id, name"));
    const stopId: Record<string, string> = {};
    for (const s of T.stops) stopId[s.key] = stops!.find((r) => r.name === s.name)!.id;
    must(await sb.from("legs").insert(DEMO_LEGS.map((l) => ({ trip_id: id, from_stop: stopId[l.from], to_stop: stopId[l.to], mode: l.mode }))));

    for (const e of T.expenses) {
      const { data: row } = must(await sb.from("expenses").insert({
        trip_id: id, title: e.title, amount_paise: e.amount_paise, category: e.category, spent_at: e.spent_at,
        paid_by: memberId[e.paid_by], scope: e.scope, split: e.split, is_fixed: e.is_fixed,
        stop_id: e.stop ? stopId[e.stop] : null, created_by: memberId[e.paid_by],
      }).select("id").single<{ id: string }>());
      if (e.participants?.length) {
        must(await sb.from("expense_participants").insert(e.participants.map((p) => ({ expense_id: row!.id, member_id: memberId[p] }))));
      }
    }
    must(await sb.from("activity").insert({
      trip_id: id, actor: meRow!.id, kind: "demo.created",
      payload: { note: `Demo cloned for ${dn.data}. You are Aman (admin).` },
    }));
    return ok({ id });
  } catch (e) {
    await sb.from("trips").delete().eq("id", id);
    return dbFail(e as Error, "Couldn't create the demo trip. Please try again.");
  }
}

export async function getMyTrips(): Promise<ActionResult<(TripRow & { role: string })[]>> {
  const u = await getUser();
  if (isFail(u)) return u;
  const { data, error } = await u.supabase.from("members").select("role, trips(*)").eq("user_id", u.user.id);
  if (error) return dbFail(error);
  type Row = { role: string; trips: TripRow | TripRow[] | null };
  const list = ((data ?? []) as Row[])
    .map((r) => ({ ...(Array.isArray(r.trips) ? r.trips[0] : r.trips)!, role: r.role }))
    .filter((t) => t.id)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  return ok(list);
}
