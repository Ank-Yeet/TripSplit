import { shares } from "./ledger";
import { computeLedger, liveExpenses } from "./adapt";
import { tripDay, tripLength } from "./dates";
import { paiseToDecimalString } from "./money";
import { CATEGORIES, type Category, type ExpenseRow, type MemberRow, type TripRow } from "./types";

export function tripSummary(trip: TripRow, members: MemberRow[], expenseRows: ExpenseRow[]) {
  const L = computeLedger(members, expenseRows);
  const live = liveExpenses(expenseRows);
  const total = live.reduce((a, e) => a + e.amount_paise, 0);

  const byCategory = CATEGORIES.map((c) => ({
    category: c as Category,
    amount: live.filter((e) => e.category === c).reduce((a, e) => a + e.amount_paise, 0),
  })).filter((x) => x.amount > 0);

  // Day buckets cover the trip, widened if expenses fall outside it.
  const days = live.map((e) => tripDay(Date.parse(e.spent_at), trip.start_date, trip.timezone));
  const n = Math.max(tripLength(trip.start_date, trip.end_date), ...days, 1);
  const lo = Math.min(1, ...days);
  const byDay: { day: number; label: string; amount: number; cumulative: number }[] = [];
  let cum = 0;
  for (let d = lo; d <= n; d++) {
    const amount = live.filter((_, i) => days[i] === d).reduce((a, e) => a + e.amount_paise, 0);
    cum += amount;
    byDay.push({ day: d, label: d < 1 ? `Before (${d})` : `Day ${d}`, amount, cumulative: cum });
  }

  const perPerson = members.map((m) => ({
    id: m.id, name: m.display_name,
    paid: L.paid.get(m.id) ?? 0, consumed: L.consumed.get(m.id) ?? 0, net: L.net.get(m.id) ?? 0,
  }));
  const average = members.length ? Math.round(total / members.length) : 0;
  return { ledger: L, total, average, byCategory, byDay, perPerson };
}

const csvCell = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

export function expensesCsv(trip: TripRow, members: MemberRow[], expenseRows: ExpenseRow[]): string {
  const name = (id: string) => members.find((m) => m.id === id)?.display_name ?? "?";
  const L = computeLedger(members, expenseRows);
  const header = ["Date", "Day", "Title", "Category", "Amount", "Currency", "Paid by", "Split", "Scope", "Fixed", "Shares"];
  const rows = liveExpenses(expenseRows).sort((a, b) => Date.parse(a.spent_at) - Date.parse(b.spent_at)).map((e) => {
    const le = L.expenses.find((x) => x.id === e.id)!;
    // Re-derive the per-person shares from the ledger for transparency.
    const parts = L.members.map((m) => {
      const s = sharesFor(le.id, m.id, L);
      return s ? `${m.name}: ${paiseToDecimalString(s)}` : null;
    }).filter(Boolean).join("; ");
    return [
      e.spent_at, String(tripDay(Date.parse(e.spent_at), trip.start_date, trip.timezone)), e.title, e.category,
      paiseToDecimalString(e.amount_paise), trip.base_currency, name(e.paid_by), e.split, e.scope,
      e.is_fixed ? "yes" : "no", parts,
    ];
  });
  return [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\n");
}

function sharesFor(expenseId: string, memberId: string, L: ReturnType<typeof computeLedger>): number {
  const e = L.expenses.find((x) => x.id === expenseId);
  return e ? shares(e, L.members).get(memberId) ?? 0 : 0;
}

export function upiLink(opts: { upi: string; payeeName: string; paise: number; tripName: string; currency?: string }) {
  const q = new URLSearchParams({
    pa: opts.upi, pn: opts.payeeName, am: paiseToDecimalString(opts.paise), cu: opts.currency ?? "INR",
    tn: `TripSplit ${opts.tripName}`,
  });
  return `upi://pay?${q.toString().replace(/\+/g, "%20")}`;
}
