// Vitest port of the provided test.ts. Every original assertion is kept.
import { describe, it, expect } from "vitest";
import { allocate, balances, settleGreedy, settleOptimal, type Member, type Expense } from "./ledger";

const day = (d: number) => Date.UTC(2026, 11, d, 12);
const R = (rupees: number) => rupees * 100;

// --- Sample scenario from the PS (Rajasthan trip) ---
const members: Member[] = [
  { id: "aman", name: "Aman", joinedAt: day(1) - 1, leftAt: null },
  { id: "riya", name: "Riya", joinedAt: day(1) - 1, leftAt: null },
  { id: "karan", name: "Karan", joinedAt: day(1) - 1, leftAt: null },
  { id: "neha", name: "Neha", joinedAt: day(4) - 3600e3, leftAt: null }, // joins Day 4 morning
];
const ex: Expense[] = [
  { id: "hotel", title: "Jaipur hotel", amount: R(9000), paidBy: "aman", date: day(1), category: "stay",
    scope: "CUSTOM", participantIds: ["aman", "riya", "karan"], split: { type: "equal" } }, // fixed cost
  { id: "dinner", title: "Dinner", amount: R(2400), paidBy: "riya", date: day(2), category: "food",
    scope: "ALL_ACTIVE", split: { type: "equal" } },
  { id: "scooty", title: "Scooter rental", amount: R(1200), paidBy: "karan", date: day(4), category: "transport",
    scope: "ALL_ACTIVE", split: { type: "equal" } },
];

describe("sample scenario (PS Rajasthan trip)", () => {
  const b = balances(ex, members);
  it("Neha only charged for Day-4 scooter", () => expect(b.consumed.get("neha")).toBe(R(300)));
  it("net balances", () =>
    expect(Object.fromEntries(b.net)).toEqual({ aman: R(4900), riya: R(-1700), karan: R(-2900), neha: R(-300) }));
  it("settlement is 3 transfers, all to Aman", () => {
    const s = settleOptimal(b.net);
    expect(s.length).toBe(3);
    expect(s.every((x) => x.to === "aman")).toBe(true);
  });
});

describe("edge cases", () => {
  it("rounding: ₹100 / 3 sums exactly", () => {
    expect(allocate(R(100), [1, 1, 1])).toEqual([3334, 3333, 3333]);
  });
  it("rounding: weighted 1:2:2 of 1001 paise", () =>
    expect(allocate(1001, [1, 2, 2]).reduce((x, y) => x + y)).toBe(1001));
  it("rounding: 10,000 random splits always conserve total", () => {
    for (let k = 0; k < 10000; k++) {
      const tot = Math.floor(Math.random() * 1e7);
      const w = Array.from({ length: 1 + (k % 12) }, () => 1 + Math.floor(Math.random() * 5));
      expect(allocate(tot, w).reduce((x, y) => x + y)).toBe(tot);
    }
  });
  it("leaves early: not charged after exit", () => {
    const ms = members.map((m) => (m.id === "karan" ? { ...m, leftAt: day(3) } : m));
    expect(balances(ex, ms).consumed.get("karan")).toBe(R(3000 + 800)); // hotel + dinner, no scooter
  });
  it("admin explicitly includes late joiner in earlier expense", () => {
    const e2 = ex.map((e) =>
      e.id === "dinner" ? { ...e, scope: "CUSTOM" as const, participantIds: ["aman", "riya", "karan", "neha"] } : e);
    expect(balances(e2, members).consumed.get("neha")).toBe(R(600 + 300));
  });
  it("payer in split: own share not owed to self", () => {
    const bb = balances([ex[1]], members);
    expect(bb.net.get("riya")).toBe(R(1600));
  });
  it("exact split must match total", () => {
    expect(() =>
      balances([{ ...ex[1], scope: "CUSTOM", participantIds: ["aman", "riya"],
        split: { type: "exact", amounts: { aman: 1000, riya: 1000 } } }], members)).toThrow();
  });
  it("circular debt A→B→C→A collapses", () => {
    const m3: Member[] = ["a", "b", "c"].map((id) => ({ id, name: id, joinedAt: 0, leftAt: null }));
    const one = (id: string, payer: string, debtor: string, amt: number): Expense => ({ id, title: id, amount: amt,
      paidBy: payer, date: 1, category: "other", scope: "CUSTOM", participantIds: [debtor], split: { type: "equal" } });
    const s = settleOptimal(balances([one("1", "b", "a", 500), one("2", "c", "b", 500), one("3", "a", "c", 500)], m3).net);
    expect(s.length).toBe(0);
  });
  it("optimal beats greedy: +400,+500,+600,-600,-900 → 3 vs 4", () => {
    const net = new Map([["a", 400], ["b", 500], ["c", 600], ["d", -600], ["e", -900]]);
    const g = settleGreedy(net), o = settleOptimal(net);
    expect(g.length).toBe(4);
    expect(o.length).toBe(3);
  });
  it("optimal settlement always clears every balance (fuzz)", () => {
    for (let k = 0; k < 300; k++) {
      const n = 2 + (k % 12);
      const vals = Array.from({ length: n - 1 }, () => (Math.floor(Math.random() * 20) - 10) * 100);
      vals.push(-vals.reduce((a, b) => a + b, 0));
      const net = new Map(vals.map((v, i) => [`p${i}`, v]));
      const s = settleOptimal(net), g = settleGreedy(net), chk = new Map(net);
      for (const x of s) { chk.set(x.from, chk.get(x.from)! + x.amount); chk.set(x.to, chk.get(x.to)! - x.amount); }
      expect([...chk.values()].every((v) => v === 0)).toBe(true);
      expect(s.length <= g.length).toBe(true);
    }
  });
  it("optimal is fast at 18 people", () => {
    const vals = Array.from({ length: 17 }, (_, i) => (((i * 7919) % 41) - 20) * 100);
    vals.push(-vals.reduce((a, b) => a + b, 0));
    const t0 = performance.now();
    settleOptimal(new Map(vals.map((v, i) => [`p${i}`, v])));
    expect(performance.now() - t0).toBeLessThan(5000);
  });
});

describe("acceptance §10 (pure logic)", () => {
  it("#3 split among some people: only those balances change", () => {
    const e: Expense = { id: "x", title: "x", amount: R(500), paidBy: "aman", date: day(2), category: "food",
      scope: "CUSTOM", participantIds: ["aman", "riya"], split: { type: "equal" } };
    const b = balances([e], members);
    expect(b.net.get("karan")).toBe(0);
    expect(b.net.get("neha")).toBe(0);
    expect(b.net.get("aman")).toBe(R(250));
    expect(b.net.get("riya")).toBe(R(-250));
  });
  it("#2 marked as left afterwards still removes them from later ALL_ACTIVE expenses", () => {
    // left_at is set retroactively (Day 3) after the Day-4 scooter was recorded: read-time resolution excludes them.
    const ms = members.map((m) => (m.id === "neha" ? { ...m, leftAt: day(4) } : m));
    expect(balances(ex, ms).consumed.get("neha")).toBe(0); // t < leftAt is false at exactly left_at
  });
  it("net always sums to zero (fuzz over random expenses)", () => {
    for (let k = 0; k < 200; k++) {
      const es: Expense[] = Array.from({ length: 1 + (k % 7) }, (_, i) => ({
        id: `e${i}`, title: "t", amount: 1 + Math.floor(Math.random() * 1e6),
        paidBy: members[i % 4].id, date: day(1 + (i % 6)), category: "other", scope: "ALL_ACTIVE",
        split: i % 2 ? { type: "equal" } : { type: "shares", shares: { aman: 2, riya: 1, karan: 3, neha: 1 } },
      }));
      const net = balances(es, members).net;
      expect([...net.values()].reduce((a, b) => a + b, 0)).toBe(0);
    }
  });
});
