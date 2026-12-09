# Testing

## Automated
```
pnpm typecheck && pnpm test && pnpm build
```
- `src/lib/ledger.test.ts`: every assertion from the provided `test.ts`, plus §10 #2, #3 and net-sums-to-zero fuzzing.
- `src/lib/scenario.test.ts`: the PS Rajasthan scenario end to end through the DB-row adapter (balances, the 3 transfers, "Why?" reasons, the inactive-participant check, leave preview, exact-split rejection, soft delete). Also the full demo seed (extras keep the same balances), summary aggregations, CSV and the UPI link.
- `src/lib/helpers.test.ts`: money parsing/formatting without floats, trip-day maths in the trip time zone, and fractional positions including collision repair.

## Manual checklist (live site, two browsers)
Use **Browser A** (normal window) and **Browser B** (incognito). Start in A with **Try the demo trip**. You are Aman (admin).

| # | Scenario | Steps | Expected |
|---|---|---|---|
| 1 | Joins mid-trip | Balances → tap **Neha** → "Why?" | Hotel and dinner show "not yet joined"; scooter shows ₹300. In A, add an expense dated Day 2 → Customise: Neha is greyed with "Joined Day 4". As admin you can tick her ("Admin override" badge). In B, join via the invite link as a new person, open an old expense → the late person can't be ticked. |
| 2 | Leaves early | People → Karan → **Mark as left…** → set Day 3 | The dialog lists the scooter as no longer including Karan. After saving, Karan's share drops by ₹300. **Undo "left"** restores it. |
| 3 | Split among some | Add ₹500, Customise → only Aman and Riya | Only Aman's and Riya's balances change. |
| 4 | Payer in split | Riya's dinner | Riya's Why sheet shows paid ₹2,400 and share ₹800, with no line where she owes herself. |
| 5 | ₹100 split 3 ways | Add ₹100 split equal between 3 people | Preview shows ₹33.34 / ₹33.33 / ₹33.33. |
| 6 | Circular debts | New trip with A, B, C: B pays ₹5 for A only, C pays ₹5 for B only, A pays ₹5 for C only | "Nobody owes anybody anything", 0 transfers. |
| 7 | Concurrent edit | Open the same expense in A and B. Change the title in A and save, then change it in B and save | B gets "Aman just changed this — reloaded latest" and the form stays open with B's draft plus the latest values. |
| 8 | Insert stop | Route → between Jaipur and Pushkar → **Insert stop** "Kishangarh" | It appears in B within a second, at the same position. Both new legs show **Car / cab**. |
| 9 | Leg mode | Change Pushkar → Udaipur to Train in A | B shows Train for that leg only. |
| 10 | Exact mismatch | Add ₹100, split Exact: 50 + 40 | Shows "₹10.00 remaining" and Save stays disabled. A crafted request is rejected by the server: "Exact amounts add up to 90.00, but the total is 100.00". |
| 11 | Optimal vs greedy | Covered by unit test (+400,+500,+600,−600,−900 → 3 vs 4). In the app, Summary → "How we computed this" shows both counts. | |
| PS | Sample scenario | Demo trip → Balances | Aman +₹4,900, Riya −₹1,700, Karan −₹2,900, Neha −₹300. Settle: Karan→Aman ₹2,900, Riya→Aman ₹1,700, Neha→Aman ₹300 · "3 transfers — proven minimum". |
| R | Optimise route | Route → add stop "Agra" at the end → **Optimise route** → untick "Keep Agra as the final stop" | Suggests Delhi → Agra → Jaipur → Ajmer → Pushkar → Udaipur, about 1,115 km → 763 km. **Apply** reorders for everyone; the activity feed says "optimised the stop order (saves about 352 km)". With 5 demo stops it says the order is already the shortest. |
| D | Day replay | Balances → drag **Replay balances** to Day 2 | Neha shows ₹0 (not joined yet), each person shows their change on Day 2, and Settle now shows a read-only plan. "Back to now" returns to live balances. |

Also check: the realtime presence avatars show in both windows; the Activity feed updates live; close the trip (⋯ → Close trip) → everything is read-only except **Mark as paid**; the Summary shows charts and CSV download works; everything is usable at 375px width.
