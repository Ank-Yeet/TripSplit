import { describe, it, expect } from "vitest";
import { settleMinimum } from "./adapt";
import { settleGreedy, settleOptimal, type Transfer } from "./ledger";
import { MAX_OPTIMISE_STOPS, pathKm, shortestOrder, type LatLng } from "./route-opt";

// Deterministic PRNG so failures reproduce.
function rng(seed: number) { return () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31); }

function clears(net: Map<string, number>, ts: Transfer[]) {
  const left = new Map(net);
  for (const t of ts) { left.set(t.from, left.get(t.from)! + t.amount); left.set(t.to, left.get(t.to)! - t.amount); }
  return [...left.values()].every((v) => v === 0);
}
function randomNet(r: () => number, n: number, pool = [100, 200, 300, 500]) {
  const net = new Map<string, number>(); let sum = 0;
  for (let i = 0; i < n - 1; i++) { const v = pool[Math.floor(r() * pool.length)] * (r() < 0.5 ? -1 : 1); net.set(`p${i}`, v); sum += v; }
  net.set(`p${n - 1}`, -sum);
  return net;
}

describe("settleMinimum (opposite-pair pre-pass + exact DP)", () => {
  it("always matches the plain exact DP's count and clears every balance", () => {
    const r = rng(7);
    for (let k = 0; k < 300; k++) {
      const net = randomNet(r, 2 + Math.floor(r() * 10));
      const m = settleMinimum(net);
      expect(m.exact).toBe(true);
      expect(m.transfers.length).toBe(settleOptimal(net).length);
      expect(clears(net, m.transfers)).toBe(true);
    }
  });
  it("stays exact past 20 people when pairs cancel (plain DP would fall back to greedy)", () => {
    const net = new Map<string, number>();
    for (let i = 0; i < 18; i++) { net.set(`c${i}`, (i + 1) * 100); net.set(`d${i}`, -(i + 1) * 100); }
    net.set("x", 700); net.set("y", -300); net.set("z", -400);
    const m = settleMinimum(net);
    expect(net.size).toBe(39);
    expect(m.exact).toBe(true);
    expect(m.paired).toBe(18);
    expect(m.transfers.length).toBe(18 + 2);
    expect(clears(net, m.transfers)).toBe(true);
    expect(settleOptimal(net).length).toBe(settleGreedy(net).length); // >20 → greedy fallback inside ledger.ts
  });
  it("reports non-exact when more than 20 unpaired balances remain", () => {
    const net = new Map<string, number>(); let sum = 0;
    for (let i = 0; i < 24; i++) { const v = (i % 2 ? -1 : 1) * (1000 + 7 * i); net.set(`p${i}`, v); sum += v; }
    net.set("last", -sum); // 25 distinct magnitudes → nothing pairs off
    const m = settleMinimum(net);
    expect(m.paired).toBe(0);
    expect(m.exact).toBe(false);
    expect(clears(net, m.transfers)).toBe(true);
  });
  it("why we do NOT split by who-shared-expenses clusters: it can lose the minimum", () => {
    // Cluster A: P paid 2 for Q and R. Cluster B: U and V each paid 1 for W. No expense links A and B.
    const a = new Map([["P", 200], ["Q", -100], ["R", -100]]);
    const b = new Map([["U", 100], ["V", 100], ["W", -200]]);
    const perCluster = settleOptimal(a).length + settleOptimal(b).length;
    const whole = settleOptimal(new Map([...a, ...b])).length;
    expect(perCluster).toBe(4);
    expect(whole).toBe(3); // P←W, Q→U, R→V
    expect(settleMinimum(new Map([...a, ...b])).transfers.length).toBe(3);
  });
});

describe("shortestOrder (Held-Karp)", () => {
  const perms = (a: number[]): number[][] => a.length <= 1 ? [a] : a.flatMap((x, i) => perms([...a.slice(0, i), ...a.slice(i + 1)]).map((p) => [x, ...p]));
  const pts = (r: () => number, n: number): LatLng[] => Array.from({ length: n }, () => ({ lat: 20 + r() * 10, lng: 70 + r() * 10 }));

  it("matches brute force over every order (free end and fixed end)", () => {
    const r = rng(11);
    for (let k = 0; k < 30; k++) {
      const p = pts(r, 3 + Math.floor(r() * 5));
      const n = p.length;
      const free = Math.min(...perms([...Array(n).keys()].slice(1)).map((o) => pathKm(p, [0, ...o])));
      const fixed = Math.min(...perms([...Array(n - 1).keys()].slice(1)).map((o) => pathKm(p, [0, ...o, n - 1])));
      const a = shortestOrder(p, false), b = shortestOrder(p, true);
      expect(a.km).toBeCloseTo(free, 6);
      expect(b.km).toBeCloseTo(fixed, 6);
      expect(a.km).toBeCloseTo(pathKm(p, a.order), 6);
      expect(b.order[0]).toBe(0);
      expect(b.order[n - 1]).toBe(n - 1);
      expect([...a.order].sort((x, y) => x - y)).toEqual([...Array(n).keys()]);
    }
  });
  it("fixes the classic zig-zag: Jaipur → Udaipur → Ajmer → Jodhpur becomes Jaipur → Ajmer → Udaipur/Jodhpur", () => {
    const jaipur = { lat: 26.91, lng: 75.79 }, udaipur = { lat: 24.58, lng: 73.71 }, ajmer = { lat: 26.45, lng: 74.64 }, jodhpur = { lat: 26.24, lng: 73.02 };
    const p = [jaipur, udaipur, ajmer, jodhpur];
    const best = shortestOrder(p, false);
    expect(best.order[1]).toBe(2); // Ajmer right after Jaipur
    expect(best.km).toBeLessThan(pathKm(p, [0, 1, 2, 3]));
  });
  it("handles tiny inputs and the size limit", () => {
    expect(shortestOrder([{ lat: 0, lng: 0 }], false).order).toEqual([0]);
    expect(shortestOrder([{ lat: 0, lng: 0 }, { lat: 1, lng: 1 }], true).order).toEqual([0, 1]);
    const big = pts(rng(5), MAX_OPTIMISE_STOPS);
    const t0 = performance.now();
    expect(shortestOrder(big, true).order).toHaveLength(MAX_OPTIMISE_STOPS);
    expect(performance.now() - t0).toBeLessThan(2000);
    expect(() => shortestOrder(pts(rng(5), MAX_OPTIMISE_STOPS + 1), true)).toThrow();
  });
});
