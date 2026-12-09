# TripSplit

A collaborative group-trip planner: **plan** a multi-stop route with a travel mode per leg, **collaborate** live (including people who join late or leave early), **track** shared expenses, and **settle** with the proven minimum number of payments.

## Live link and demo
- **Live:** https://tripsplit-nine-nu.vercel.app
- **Demo:** on the home page, tap **Try the demo trip** and enter any name. You get your *own private copy* of a 6-day Rajasthan trip (Delhi → Jaipur → Ajmer → Pushkar → Udaipur) with Aman, Riya, Karan and Neha, who joins on Day 4. You play Aman, the admin, so nothing you do affects other evaluators.
- To test collaboration, open **People → Invite** and use the link in another browser or an incognito window. Joining with the name "Neha" claims Neha's spot.

## Features
- **Trips & people:** anonymous sign-in with a display name; create a trip (origin and destination become the first and last stops); invite by link, big join code, QR code or native share; roles (admin/member); mark as left (with a preview of which expenses change) and undo; placeholder members with a chosen join time; closed trips are read-only.
- **Route:** ordered stops using fractional indexing, ordered by `(position, id)`; "+ Insert stop" between any two stops; drag to reorder (dnd-kit, keyboard accessible, optimistic); a mode chip per leg (car/cab, bus, train, flight, bike, walk) with icons and colours; inserted stops inherit the surrounding leg's mode; arrival/departure/stay/notes; **map tab** (Leaflet + OSM) with mode-coloured lines, geocoded via a throttled, cached server route; **Optimise route**: exact shortest stop order (Held-Karp DP, `O(2ⁿ·n²)`, up to 16 stops) starting from the first stop, optionally keeping the last stop fixed, with a before/after distance preview, applied in one version-checked write.
- **Expenses:** 3-tap quick add (amount → title/category → payer → Save) in a bottom sheet; full form with date-time, payer, equal / exact / shares split, participant picker and stop link; live "₹X remaining / over" for exact splits; **late-joiner rule** with greyed-out people and admin-only override (also enforced by the server with a 403); fixed costs; edit/delete permissions; soft delete with an Undo toast; optimistic add.
- **Balances:** live net per person (green "is owed" / red "owes") with paid and consumed; a **day replay slider** that shows balances and the settlement plan as they stood at the end of any trip day, with each person's change that day; a **Settle now** plan; a **"Why?" sheet** listing every expense and the reason they were in or out ("not yet joined", "left", "not selected", "admin included").
- **Summary (`/trip/[id]/summary`):** totals and average; category donut + table; spend by day (Day 1..N in the trip time zone) with a cumulative line; paid vs consumed grouped bars + table; settlement plan with a **"N transfers — proven minimum"** badge and "How we computed this" (greedy count and zero-sum groups); **Pay via UPI** / copy amount; **Mark as paid**; CSV export; share summary (Web Share, clipboard or WhatsApp).
- **Realtime:** one Supabase channel per trip (`trip:{id}`) with `postgres_changes` → TanStack Query invalidation; refetch on focus and every 15 s as a fallback; **presence** avatar stack; activity feed.
- **Data safety:** optimistic concurrency (`version`) on every update with a friendly CONFLICT flow; every mutation logs an `activity` row; RLS on every table.

## Tech stack
Next.js 15 (App Router, TypeScript strict, Server Actions) · pnpm · Tailwind CSS v4 + shadcn/ui (Base UI) · lucide-react · sonner · Supabase (Postgres, anonymous Auth, Realtime postgres_changes + Presence) · TanStack Query · Zod · Recharts · dnd-kit · react-leaflet + OpenStreetMap · fractional-indexing · qrcode · Vitest · Vercel.

## Architecture
```mermaid
flowchart LR
  subgraph Browser
    UI[React client components\nTanStack Query cache] -->|server actions| SA
    UI -->|select via RLS| PG
    RT[Realtime channel trip:id\npostgres_changes + presence] -->|invalidate queries| UI
  end
  subgraph "Next.js on Vercel"
    SA[Server actions\nZod → ledger validation → RLS writes] --> PG
    GEO[/api/geocode\n1 req/s, cached/] --> NOM[(Nominatim)]
    LEDGER[[src/lib/ledger.ts\npure money engine]]
    SA -.uses.-> LEDGER
  end
  UI -.uses.-> LEDGER
  subgraph Supabase
    PG[(Postgres + RLS\ncreate_trip / join_trip RPCs)] --> RT
    AUTH[Anonymous Auth] --- PG
  end
```
Balances are never stored. They are recomputed from members and expenses by the ledger, on the client for display and on the server for validation.

## Setup
```bash
pnpm install
cp .env.example .env.local   # fill in the Supabase URL + anon key
pnpm dev
```
Supabase steps (create the project, **enable Anonymous Sign-ins**, run `supabase/migrations/0001_init.sql`) are in [HUMAN_TODO.md](HUMAN_TODO.md).

Checks: `pnpm typecheck && pnpm test && pnpm build`.

## Environment variables
| Name | Where | Purpose |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | client + server | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | client + server | anon key (RLS protects data) |
| `SUPABASE_SERVICE_ROLE_KEY` | server only, optional | not used at runtime; demo cloning uses the visitor's own session |
| `GEMINI_API_KEY` | optional | reserved for AI stop tips (not implemented) |

## How the late-joiner rule works
Each member has `joined_at` and an optional `left_at`. A member is **active at time t** when `joined_at <= t && (left_at is null || t < left_at)`.
- An expense with scope **`ALL_ACTIVE`** (the default equal split) has no stored participant list. Its participants are **worked out when it's read**: whoever was active at `spent_at`. So someone who joins on Day 4 is never charged for Day 1–3 expenses, and marking someone as left *later* automatically removes them from every `ALL_ACTIVE` expense at or after `left_at`.
- **`CUSTOM`** expenses store an explicit list. The picker greys out people who weren't active at that time ("Joined Day 4", "Left Day 3"). Only an **admin** can include them; that sets `admin_override` and shows a badge. The server action rejects a non-admin's attempt with FORBIDDEN (403).
- Joining calls the `join_trip` RPC (`joined_at = now()`), and the joiner sees *"You joined on Day 4. You won't be charged for earlier expenses."*

## How settlement works
1. **Net balances:** for every person, `net = paid − consumed`. The nets always add up to 0.
2. **Zero-sum groups:** a set of people whose nets cancel out can settle among themselves with *k − 1* payments. Splitting the non-zero people into the **largest number of disjoint zero-sum groups** therefore gives the minimum: **min transfers = (#non-zero people) − (max #groups)** (Verhoeff, 2004).
3. **Exact search:** `settleOptimal` runs a bitmask DP over all subsets (`O(2ⁿ·n)`), reconstructs the groups and settles each one greedily. The UI badge says "proven minimum" because the DP is exhaustive.
4. **Safe pre-pass (`settleMinimum` in `adapt.ts`):** anyone owed exactly ₹x is paired with someone who owes exactly ₹x before the DP runs. This provably never costs an extra payment (some optimal plan always contains that pair), and it shrinks the DP so big groups with matching amounts still get an exact answer.
5. **NP-hardness:** minimising the number of transfers is NP-hard in general (it contains subset-sum; see Pătcaş). If more than **20** people still have a balance after the pre-pass, we fall back to **greedy** (largest debtor pays largest creditor), which needs at most *n − 1* transfers, and the badge says "near-minimum" instead of "proven minimum".
6. **What we deliberately don't do:** splitting people into clusters of who shared expenses and solving each cluster alone. It's faster but can lose the minimum: clusters {+2, −1, −1} and {+1, +1, −2} need 4 payments separately but 3 together. This is a test case.
7. **Worked example:** balances +400, +500, +600, −600, −900. Greedy gives 4 transfers. The DP finds the groups {+600, −600} and {+400, +500, −900}, so 5 − 2 = **3** transfers.

The PS scenario (Aman +₹4,900, Riya −₹1,700, Karan −₹2,900, Neha −₹300) settles as Karan→Aman ₹2,900, Riya→Aman ₹1,700, Neha→Aman ₹300. That's 3 transfers, covered by tests.

## Rounding
All money is **integer paise**. Equal and weighted splits use the **largest-remainder (Hamilton) method**: everyone gets `floor(total·w/W)`, and the leftover paise go to the largest remainders, with ties broken deterministically by join time and then id. So ₹100 / 3 = ₹33.34 + ₹33.33 + ₹33.33, and the parts always add up exactly to the total (fuzz-tested over 10,000 random splits). Exact splits must add up to the total or they're rejected. User input like "₹1,234.50" is parsed as a string, never through floats.

## Concurrency approach
- Every update is `update … where id = $1 and version = $2` with `version + 1`. Zero rows changed → **CONFLICT**. The client shows *"Riya just changed this — reloaded latest"*, refetches, and keeps your draft open next to the latest saved values.
- Inserts never conflict. Concurrent stop inserts at the same spot may share a `position`; ordering by `(position, id)` keeps the order identical everywhere, and a later insert into that gap re-keys the run.
- Realtime events invalidate queries. Refetching on focus and every 15 s is the fallback.
- Expense adds and stop reorders are optimistic and roll back if the server rejects them.

## Extra features
- ✅ UPI pay links (`upi://pay?...`) + mark as paid (works on closed trips)
- ✅ "Why do I owe this?" explainer
- ✅ Route map with mode-coloured lines (Nominatim through a throttled, cached server route; coordinates saved on the stop)
- ✅ Presence avatar stack + live activity feed
- ✅ Optimise route (Held-Karp) and day-by-day balance replay
- ⏳ Gemini stop tips, multi-currency with frozen FX, and budget are not implemented yet

## Screenshots
To be captured into `/docs/screenshots` once the Supabase project is connected.

## Open-source libraries used
next, react, react-dom, typescript, tailwindcss, @tailwindcss/postcss, tw-animate-css, shadcn (CLI + generated components), @base-ui/react, class-variance-authority, clsx, tailwind-merge, lucide-react, sonner, @supabase/supabase-js, @supabase/ssr, @tanstack/react-query, zod, recharts, @dnd-kit/core, @dnd-kit/sortable, @dnd-kit/utilities, leaflet, react-leaflet, fractional-indexing, qrcode, server-only, vitest, eslint, eslint-config-next. Map data © OpenStreetMap contributors; geocoding by Nominatim.
