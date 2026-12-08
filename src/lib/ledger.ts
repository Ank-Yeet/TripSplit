// TripSplit money core: pure, deterministic, integer minor units (paise).
// No floats touch money. No LLM touches money.

export type Id = string;
export interface Member { id: Id; name: string; joinedAt: number; leftAt: number | null; }
export type Split =
  | { type: "equal" }                                  // equal among participants
  | { type: "exact"; amounts: Record<Id, number> }     // paise per person, must sum to total
  | { type: "shares"; shares: Record<Id, number> };    // bonus: weights (e.g. 2 nights vs 1)
export interface Expense {
  id: Id; title: string; amount: number; /* paise */ paidBy: Id; date: number;
  category: "stay" | "food" | "transport" | "activities" | "shopping" | "other";
  scope: "ALL_ACTIVE" | "CUSTOM";   // ALL_ACTIVE = resolved from membership at expense date
  participantIds?: Id[];            // used when scope = CUSTOM (admin may include ineligible people)
  split: Split;
}

/** Active at time t: joined on/before t and not yet left. */
export const isActiveAt = (m: Member, t: number) =>
  m.joinedAt <= t && (m.leftAt === null || t < m.leftAt);

export function resolveParticipants(e: Expense, members: Member[]): Id[] {
  const ids = e.scope === "ALL_ACTIVE"
    ? members.filter(m => isActiveAt(m, e.date)).map(m => m.id)
    : [...(e.participantIds ?? [])];
  // Deterministic order (join time, then id) so remainder paise always land on the same people.
  const byId = new Map(members.map(m => [m.id, m]));
  return ids.sort((a, b) => (byId.get(a)!.joinedAt - byId.get(b)!.joinedAt) || a.localeCompare(b));
}

/** Largest-remainder (Hamilton) allocation: parts are integers and sum exactly to total. */
export function allocate(total: number, weights: number[]): number[] {
  if (!Number.isInteger(total)) throw new Error("amount must be integer paise");
  const W = weights.reduce((a, b) => a + b, 0);
  if (W <= 0) throw new Error("no participants");
  // Integer math only: floor(total*w/W) and remainder total*w mod W.
  const base = weights.map(w => Math.floor((total * w) / W));
  const rem = weights.map((w, i) => ({ i, r: (total * w) % W }));
  let left = total - base.reduce((a, b) => a + b, 0);
  rem.sort((a, b) => (b.r - a.r) || (a.i - b.i)); // stable, deterministic tie-break
  for (let k = 0; k < left; k++) base[rem[k].i] += 1;
  return base;
}

export function shares(e: Expense, members: Member[]): Map<Id, number> {
  const people = resolveParticipants(e, members);
  const out = new Map<Id, number>();
  if (e.split.type === "exact") {
    const sum = Object.values(e.split.amounts).reduce((a, b) => a + b, 0);
    if (sum !== e.amount) throw new Error(`exact split sums to ${sum}, expected ${e.amount}`);
    for (const [id, v] of Object.entries(e.split.amounts)) if (v) out.set(id, v);
    return out;
  }
  const w = e.split.type === "shares" ? people.map(p => (e.split as any).shares[p] ?? 0) : people.map(() => 1);
  allocate(e.amount, w).forEach((v, i) => out.set(people[i], v));
  return out;
}

/** Net balance per member: + means is owed, - means owes. Always sums to 0. */
export function balances(expenses: Expense[], members: Member[]) {
  const paid = new Map<Id, number>(), consumed = new Map<Id, number>();
  for (const m of members) { paid.set(m.id, 0); consumed.set(m.id, 0); }
  for (const e of expenses) {
    paid.set(e.paidBy, paid.get(e.paidBy)! + e.amount);
    for (const [id, v] of shares(e, members)) consumed.set(id, consumed.get(id)! + v);
  }
  const net = new Map<Id, number>();
  for (const m of members) net.set(m.id, paid.get(m.id)! - consumed.get(m.id)!);
  return { paid, consumed, net };
}

export interface Transfer { from: Id; to: Id; amount: number; }

/** Greedy: biggest debtor pays biggest creditor. <= n-1 transfers, O(n log n). Not always minimal. */
export function settleGreedy(net: Map<Id, number>): Transfer[] {
  const cr = [...net].filter(([, v]) => v > 0).map(([id, v]) => ({ id, v }));
  const db = [...net].filter(([, v]) => v < 0).map(([id, v]) => ({ id, v: -v }));
  const out: Transfer[] = [];
  const order = (a: { id: Id; v: number }, b: { id: Id; v: number }) => (b.v - a.v) || a.id.localeCompare(b.id);
  while (cr.length && db.length) {
    cr.sort(order); db.sort(order);
    const c = cr[0], d = db[0], x = Math.min(c.v, d.v);
    out.push({ from: d.id, to: c.id, amount: x });
    c.v -= x; d.v -= x;
    if (!c.v) cr.shift(); if (!d.v) db.shift();
  }
  return out;
}

/**
 * Exact minimum number of transfers.
 * min transfers = (#non-zero people) - (max # of disjoint zero-sum groups)  [Verhoeff 2004]
 * Bitmask DP over subsets, O(2^n * n). Fine up to ~20 non-zero balances; fall back to greedy beyond.
 */
export function settleOptimal(net: Map<Id, number>, maxN = 20): Transfer[] {
  const ppl = [...net].filter(([, v]) => v !== 0).sort((a, b) => a[0].localeCompare(b[0]));
  const n = ppl.length;
  if (n === 0) return [];
  if (n > maxN) return settleGreedy(net);
  const N = 1 << n, sum = new Float64Array(N), dp = new Int8Array(N);
  for (let m = 1; m < N; m++) {
    const low = m & -m, i = 31 - Math.clz32(low);
    sum[m] = sum[m ^ low] + ppl[i][1];
    let best = 0;
    for (let j = 0; j < n; j++) if (m & (1 << j)) best = Math.max(best, dp[m ^ (1 << j)]);
    dp[m] = best + (sum[m] === 0 ? 1 : 0);
  }
  // Reconstruct: peel one person at a time; every zero-sum mask we hit closes a group.
  const groups: number[][] = [];
  let m = N - 1, cur: number[] = [];
  while (m) {
    const need = dp[m] - (sum[m] === 0 ? 1 : 0);
    let j = 0;
    while (!((m & (1 << j)) && dp[m ^ (1 << j)] === need)) j++;
    cur.push(j); m ^= 1 << j;
    if (m === 0 || sum[m] === 0) { groups.push(cur); cur = []; }
  }
  return groups.flatMap(g => settleGreedy(new Map(g.map(i => ppl[i]))));
}
