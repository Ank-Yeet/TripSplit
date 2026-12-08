# TripSplit — Build Plan

Each milestone ends green: `pnpm typecheck && pnpm test && pnpm build`, then one commit.
Human-only steps live in `HUMAN_TODO.md`; judgement calls in `DECISIONS.md`.

## M0 – Scaffold & deploy
- [x] Next.js 15 (App Router, TS strict) with pnpm
- [x] Tailwind + shadcn/ui, lucide-react, sonner, Inter font, design tokens
- [x] Supabase browser/server clients (`@supabase/ssr`) + middleware session refresh
- [x] `.env.example`, `.env.local` gitignored
- [x] Vitest configured; `src/lib/ledger.ts` + `src/lib/ledger.test.ts` (all original assertions) green
- [x] Sample-scenario test (PS Rajasthan) + money parse/format helpers with tests
- [x] `supabase/migrations/0001_init.sql` (schema, RLS, `is_trip_admin`, `join_trip`, realtime publication)
- [x] `HUMAN_TODO.md`: Supabase project, Anonymous Sign-ins, run migrations, Vercel project, env vars
- [x] Placeholder page deployed to Vercel (https://tripsplit-nine-nu.vercel.app)

## M1 – Auth, trips, join
- [x] Anonymous sign-in + display name
- [x] Create trip (origin/destination → first/last stops; creator = admin)
- [x] Trip dashboard shell with bottom tabs (Route · Expenses · Balances · People)
- [x] Invite: `/join/{code}` link, copy, `navigator.share`, big code, QR
- [x] `join_trip` RPC flow + "You joined on Day N" toast
- [ ] RLS verified with two browsers (blocked on Supabase project)

## M2 – People & roles
- [x] Members list with roles, joined/left labels
- [x] Change role (admin)
- [x] Mark as left (date-time, default now) + preview of affected ALL_ACTIVE expenses + undo
- [x] Placeholder members with chosen join time
- [x] Admin guards in server actions + RLS

## M3 – Route
- [x] Stops CRUD ordered by `(position, id)`, positions generated server-side
- [x] "+ Insert stop" between any two stops; new legs inherit A→B mode
- [x] Drag reorder (dnd-kit, keyboard accessible), optimistic + rollback
- [x] Leg chips with mode picker (icon + colour), "Choose mode" when missing
- [x] Stop details: arrive/depart, stay duration, notes
- [x] Realtime channel `trip:{id}` → TanStack Query invalidation; 15s + focus refetch

## M4 – Expenses
- [x] Quick-add bottom sheet (amount → title/category → payer → Save)
- [x] Full form: date-time, payer, split equal/exact/shares, participants, stop link
- [x] Exact split live remainder; Save disabled until ₹0.00
- [x] Late-joiner greying + labels; admin-only override (`admin_override`), 403 for non-admin
- [x] Fixed costs section (`is_fixed`, CUSTOM scope)
- [x] Edit/delete with permissions; soft delete + undo toast
- [x] Server validation through `shares()`; optimistic concurrency (`version`) → CONFLICT handling
- [x] Optimistic add

## M5 – Balances & settlement
- [x] Balances tab: net (green/red), paid & consumed
- [x] "Settle now" preview (settleOptimal)
- [x] "Why?" sheet per person with reasons

## M6 – Close & summary
- [x] Close/reopen trip (admin, confirm); closed = read-only except mark-paid
- [x] `/trip/[id]/summary`: totals, category donut + table, by-day bars + cumulative line, paid vs consumed
- [x] Settlement plan with "N transfers — proven minimum" badge + "How we computed this"
- [x] CSV export + share summary text

## M7 – Polish
- [x] Design pass (375px first, 2-column desktop)
- [x] Skeletons, empty states with CTA, error states with retry everywhere
- [x] Landing page: hero, Create trip, Join with code, "Try the demo trip"
- [x] Demo seed (Rajasthan) + clone-for-visitor

## M8 – Extras (in order)
- [x] UPI pay links + mark as paid
- [x] "Why do I owe this?" explainer
- [x] Route map (Leaflet, Nominatim via server route, mode-coloured polylines)
- [x] Presence avatar stack + activity feed
- [ ] Gemini stop suggestions (optional, cached, graceful)
- [ ] Multi-currency (frozen fx at entry)
- [ ] Budget + projected total

## M9 – README + final deploy check
- [x] README (all sections in §11), Mermaid diagram
- [ ] Screenshots (needs the live Supabase project)
- [x] TESTING.md manual checklist for §10
- [x] Secret scan of git history
- [ ] Final deploy verified on phone + desktop (blocked on HUMAN_TODO.md steps 1–5)
