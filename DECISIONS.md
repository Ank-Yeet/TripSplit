# Decisions

Judgement calls made without stopping to ask. Newest last.

1. **shadcn "base-nova" style (Base UI primitives)** is what `shadcn init` produces today. Components use `render` instead of `asChild`. The generated components imported `cn` from an unrelated npm package named `cn`; I replaced that with a local `clsx` + `tailwind-merge` helper and removed the package. Default button/input heights were raised to 44px for tap targets.
2. **Ledger kept byte-for-byte.** `src/lib/ledger.ts` is the provided file unchanged; it's excluded from ESLint (it uses one `as any`) rather than edited. New money helpers live next to it in `adapt.ts`, `money.ts` and `summary.ts`, with tests.
3. **Creator's `joined_at`** = local midnight of the trip start, or now if the start is in the future (`least(start, now())`). Reading "trip start (or now if later)" literally would mean a creator who sets up a trip that already started is excluded from earlier expenses, which seemed wrong.
4. **Trip time zone** is fixed to `Asia/Kolkata` at creation (the column exists, but there's no picker yet). Day numbers ("Day 4") are calculated in the trip time zone; the date-time inputs use the browser's local zone.
5. **Exact and shares splits are always `CUSTOM` scope** with an explicit list of people. Equal splits are `ALL_ACTIVE` until the user changes the participant list. The server rejects exact/shares with `ALL_ACTIVE`.
6. **Admin override** is enforced in the server action. `admin_override` is stored per participant row. The UI shows an "Admin included" badge.
7. **Placeholders are claimed by name.** `join_trip` gives a new joiner an unclaimed placeholder with the same display name (case-insensitive), keeping the join time the admin chose. A guard trigger stops non-admins changing roles or membership dates; `join_trip` bypasses it only for the claim, through a transaction-local setting.
8. **Demo trip.** "Try the demo trip" calls `cloneDemoTrip`, which builds a private copy with the visitor's own session (no service-role key at runtime). The visitor plays **Aman (admin)** so the PS numbers read exactly as specified. The trip starts 4 days ago, so today is Day 5 of 6. Extra demo expenses are balanced (each person pays exactly their own share), so the net balances and the 3-transfer plan stay identical to the PS. This is proven in `scenario.test.ts`.
9. **`expense_participants.trip_id`** was added (filled by a trigger) so Realtime can filter that table by `trip_id`. Tables that need DELETE events use `replica identity full`.
10. **Expense updates aren't a single transaction.** The update is version-checked first, then the participant rows are replaced. A failure between the two leaves the old participants with the new header. That's acceptable for the hackathon; an RPC would fix it.
11. **Insert collisions.** Two inserts at the same spot can get the same `position`; `(position, id)` keeps the order stable. If someone later inserts *between* two rows with equal positions, `planInsert` re-keys the colliding run (tested).
12. **Moving a stop** also creates inherited legs for its new neighbours (same rule as insert). Old pair legs are never deleted, so removing a stop restores the earlier A→B mode.
13. **Leg mode changes are last-write-wins** (no version column on `legs` in the given schema). A mode change is a single field, so this is safe.
14. **Geocoded coordinates are cached on the stop** (`lat`/`lng`, without bumping `version` so they don't cause edit conflicts). Renaming a stop clears them.
15. **Conflict message** names whoever last touched the row (from the activity log): "Riya just changed this — reloaded latest". The form stays open with your draft and the latest saved values shown, and the base version moves forward so saving again is a deliberate overwrite.
16. **Milestones were committed in fewer, larger commits** than one per milestone, because the deadline was near. Each commit is green.
17. **Extras not done yet:** Gemini suggestions, multi-currency, budget. Trips do have a base currency other than INR, and UPI links only show for INR.
