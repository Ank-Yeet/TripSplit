import { describe, it, expect } from "vitest";
import { computeLedger, ledgerAtEndOfDay, explainMember, validateExpense, inactiveParticipants, expensesDroppedByLeaving } from "./adapt";
import { settleGreedy } from "./ledger";
import { DEMO_CORE_EXPENSES, DEMO_EXTRA_EXPENSES, demoTimeline, type DemoExpense } from "./demo-seed";
import { tripSummary, upiLink, expensesCsv } from "./summary";
import type { ExpenseRow, MemberRow, TripRow } from "./types";

const START = "2026-12-01";
const T = demoTimeline(START);
const R = (r: number) => r * 100;

const members: MemberRow[] = T.members.map((m) => ({
  id: m.key, trip_id: "t", user_id: null, display_name: m.name, role: m.role, joined_at: m.joined_at,
  left_at: null, upi_id: m.upi ?? null, version: 1,
}));
const trip: TripRow = {
  id: "t", name: "Rajasthan Trip", start_date: START, end_date: T.endDate, base_currency: "INR", timezone: "Asia/Kolkata",
  status: "active", join_code: "ABCDEF", created_by: "u", closed_at: null, version: 1, created_at: "",
};
function rows(list: DemoExpense[]): ExpenseRow[] {
  return list.map((e) => ({
    id: e.key, trip_id: "t", title: e.title, amount_paise: e.amount_paise, category: e.category, spent_at: T.at(e.day, e.hour),
    paid_by: e.paid_by, scope: e.scope, split: e.split, is_fixed: e.is_fixed, stop_id: null, created_by: "aman",
    version: 1, created_at: "", deleted_at: null,
    expense_participants: (e.participants ?? []).map((p) => ({ expense_id: e.key, member_id: p, exact_paise: null, weight: null, admin_override: false })),
  }));
}

describe("PS sample scenario end-to-end (seed data through the adapter + ledger)", () => {
  const L = computeLedger(members, rows(DEMO_CORE_EXPENSES));
  it("net balances match the PS", () => {
    expect(Object.fromEntries(L.net)).toEqual({ aman: R(4900), riya: R(-1700), karan: R(-2900), neha: R(-300) });
  });
  it("settlement is Karan→Aman 2900, Riya→Aman 1700, Neha→Aman 300", () => {
    const s = L.optimal.map((t) => `${t.from}>${t.to}:${t.amount}`).sort();
    expect(s).toEqual(["karan>aman:290000", "neha>aman:30000", "riya>aman:170000"]);
  });
  it("#1 late joiner explained as 'not yet joined' for earlier expenses", () => {
    const why = explainMember("neha", members, rows(DEMO_CORE_EXPENSES));
    expect(why.find((w) => w.expense.id === "dinner")!.reason).toBe("not yet joined");
    expect(why.find((w) => w.expense.id === "hotel")!.reason).toBe("not yet joined");
    expect(why.find((w) => w.expense.id === "scooter")!).toMatchObject({ reason: "included", share: R(300) });
  });
  it("#1 inactive participants are detected for admin-override enforcement", () => {
    expect(inactiveParticipants(["aman", "neha"], T.at(2, 20), members)).toEqual(["neha"]);
    expect(inactiveParticipants(["aman", "neha"], T.at(4, 20), members)).toEqual([]);
  });
  it("#2 leaving shows which later ALL_ACTIVE expenses drop", () => {
    const dropped = expensesDroppedByLeaving(members[2], T.at(3, 0), rows(DEMO_CORE_EXPENSES));
    expect(dropped.map((e) => e.id)).toEqual(["scooter"]);
  });
  it("#10 exact split that doesn't add up is rejected with a clear message", () => {
    expect(() => validateExpense({
      id: "x", title: "x", amount_paise: R(100), category: "food", spent_at: T.at(2, 1), paid_by: "aman",
      scope: "CUSTOM", split: "exact",
      participants: [{ member_id: "aman", exact_paise: 5000, weight: null }, { member_id: "riya", exact_paise: 4000, weight: null }],
    }, members)).toThrow(/add up to 90.00, but the total is 100.00/);
  });
  it("deleted expenses don't count", () => {
    const r = rows(DEMO_CORE_EXPENSES).map((e) => (e.id === "scooter" ? { ...e, deleted_at: "2026-12-05" } : e));
    expect(computeLedger(members, r).consumed.get("neha")).toBe(0);
  });
});

describe("demo seed with extra expenses (charts)", () => {
  const all = rows([...DEMO_CORE_EXPENSES, ...DEMO_EXTRA_EXPENSES]);
  const S = tripSummary(trip, members, all);
  it("extras keep the PS balances and the 3-transfer plan", () => {
    expect(Object.fromEntries(S.ledger.net)).toEqual({ aman: R(4900), riya: R(-1700), karan: R(-2900), neha: R(-300) });
    expect(S.ledger.optimal.length).toBe(3);
    expect(settleGreedy(S.ledger.net).length).toBe(3);
  });
  it("summary totals are consistent", () => {
    expect(S.total).toBe(all.reduce((a, e) => a + e.amount_paise, 0));
    expect(S.byCategory.reduce((a, c) => a + c.amount, 0)).toBe(S.total);
    expect(S.byDay.at(-1)!.cumulative).toBe(S.total);
    expect(S.byDay.map((d) => d.label)).toEqual(["Day 1", "Day 2", "Day 3", "Day 4", "Day 5", "Day 6"]);
    expect(S.perPerson.reduce((a, p) => a + p.consumed, 0)).toBe(S.total);
  });
  it("CSV has a header and one row per live expense", () => {
    expect(expensesCsv(trip, members, all).split("\n").length).toBe(all.length + 1);
  });
});

describe("UPI link", () => {
  it("formats the amount in rupees with two decimals", () => {
    expect(upiLink({ upi: "aman@okdemo", payeeName: "Aman", paise: 290000, tripName: "Rajasthan Trip" }))
      .toBe("upi://pay?pa=aman%40okdemo&pn=Aman&am=2900.00&cu=INR&tn=TripSplit%20Rajasthan%20Trip");
  });
});

describe("Day replay (ledgerAtEndOfDay)", () => {
  const all = rows([...DEMO_CORE_EXPENSES, ...DEMO_EXTRA_EXPENSES]);
  const lastDay = Math.max(...[...DEMO_CORE_EXPENSES, ...DEMO_EXTRA_EXPENSES].map((e) => e.day));
  it("before the trip nothing is owed; at the last day it equals the live ledger", () => {
    const before = ledgerAtEndOfDay(members, all, 0, START, "Asia/Kolkata");
    expect([...before.net.values()].every((v) => v === 0)).toBe(true);
    const end = ledgerAtEndOfDay(members, all, lastDay, START, "Asia/Kolkata");
    expect(Object.fromEntries(end.net)).toEqual(Object.fromEntries(computeLedger(members, all).net));
  });
  it("every intermediate day balances to zero and only counts expenses up to that day", () => {
    for (let d = 1; d <= lastDay; d++) {
      const L = ledgerAtEndOfDay(members, all, d, START, "Asia/Kolkata");
      expect([...L.net.values()].reduce((a, b) => a + b, 0)).toBe(0);
      const paid = [...L.paid.values()].reduce((a, b) => a + b, 0);
      const expected = [...DEMO_CORE_EXPENSES, ...DEMO_EXTRA_EXPENSES].filter((e) => e.day <= d).reduce((a, e) => a + e.amount_paise, 0);
      expect(paid).toBe(expected);
    }
  });
});
