// Bridges DB rows ↔ the pure ledger. Every money number shown in the app comes through here.
import {
  balances, isActiveAt, resolveParticipants, settleGreedy, settleOptimal, shares,
  type Expense, type Member, type Split, type Transfer,
} from "./ledger";
import type { ExpenseRow, MemberRow, ParticipantRow, Scope, SplitType, Category } from "./types";

export function toLedgerMember(m: Pick<MemberRow, "id" | "display_name" | "joined_at" | "left_at">): Member {
  return { id: m.id, name: m.display_name, joinedAt: Date.parse(m.joined_at), leftAt: m.left_at ? Date.parse(m.left_at) : null };
}

export interface ExpenseInput {
  id: string; title: string; amount_paise: number; category: Category; spent_at: string; paid_by: string;
  scope: Scope; split: SplitType;
  participants: Pick<ParticipantRow, "member_id" | "exact_paise" | "weight">[];
}

export function toLedgerExpense(e: ExpenseInput): Expense {
  let split: Split;
  if (e.split === "exact") {
    split = { type: "exact", amounts: Object.fromEntries(e.participants.map((p) => [p.member_id, p.exact_paise ?? 0])) };
  } else if (e.split === "shares") {
    split = { type: "shares", shares: Object.fromEntries(e.participants.map((p) => [p.member_id, p.weight ?? 0])) };
  } else split = { type: "equal" };
  return {
    id: e.id, title: e.title, amount: e.amount_paise, paidBy: e.paid_by, date: Date.parse(e.spent_at),
    category: e.category, scope: e.scope,
    participantIds: e.scope === "CUSTOM" ? e.participants.map((p) => p.member_id) : undefined,
    split,
  };
}

export function rowToInput(e: ExpenseRow): ExpenseInput {
  return { ...e, participants: e.expense_participants ?? [] };
}

export const liveExpenses = (rows: ExpenseRow[]) => rows.filter((e) => !e.deleted_at);

/** Full money picture for a trip. Never stored: always recomputed. */
export function computeLedger(memberRows: MemberRow[], expenseRows: ExpenseRow[]) {
  const members = memberRows.map(toLedgerMember);
  const expenses = liveExpenses(expenseRows).map((e) => toLedgerExpense(rowToInput(e)));
  const b = balances(expenses, members);
  const optimal = settleOptimal(b.net);
  const greedy = settleGreedy(b.net);
  return { members, expenses, ...b, optimal, greedy, groups: zeroSumGroups(optimal) };
}

/** Groups of people settled among themselves (connected components of the transfer plan). */
export function zeroSumGroups(transfers: Transfer[]): string[][] {
  const parent = new Map<string, string>();
  const find = (x: string): string => {
    if (!parent.has(x)) parent.set(x, x);
    const p = parent.get(x)!;
    if (p === x) return x;
    const r = find(p); parent.set(x, r); return r;
  };
  for (const t of transfers) parent.set(find(t.from), find(t.to));
  const out = new Map<string, string[]>();
  for (const x of parent.keys()) {
    const r = find(x);
    out.set(r, [...(out.get(r) ?? []), x]);
  }
  return [...out.values()];
}

/** Validate an expense exactly like the ledger will compute it. Throws with a readable message. */
export function validateExpense(e: ExpenseInput, memberRows: MemberRow[]): Map<string, number> {
  const ids = new Set(memberRows.map((m) => m.id));
  if (!ids.has(e.paid_by)) throw new Error("Payer is not a member of this trip");
  for (const p of e.participants) if (!ids.has(p.member_id)) throw new Error("Unknown participant");
  if (e.scope === "CUSTOM" && e.participants.length === 0) throw new Error("Pick at least one person to split with");
  if (e.split === "shares" && e.participants.some((p) => !p.weight || p.weight < 1))
    throw new Error("Every share weight must be at least 1");
  if (e.split === "exact" && e.participants.some((p) => p.exact_paise === null || p.exact_paise < 0))
    throw new Error("Every exact amount must be zero or more");
  const members = memberRows.map(toLedgerMember);
  const ledgerExpense = toLedgerExpense(e);
  if (resolveParticipants(ledgerExpense, members).length === 0)
    throw new Error("Nobody was active at that time to split this with");
  try {
    return shares(ledgerExpense, members);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const m = /exact split sums to (\d+), expected (\d+)/.exec(msg);
    if (m) throw new Error(`Exact amounts add up to ${(+m[1] / 100).toFixed(2)}, but the total is ${(+m[2] / 100).toFixed(2)}`);
    throw new Error(msg === "no participants" ? "Nobody to split this with" : msg);
  }
}

/** Members a CUSTOM expense includes although they were not active at spent_at. */
export function inactiveParticipants(memberIds: string[], spentAt: string, memberRows: MemberRow[]): string[] {
  const t = Date.parse(spentAt);
  return memberIds.filter((id) => {
    const m = memberRows.find((r) => r.id === id);
    return !m || !isActiveAt(toLedgerMember(m), t);
  });
}

export type WhyReason = "included" | "admin included" | "not yet joined" | "left" | "not selected";
export interface WhyLine { expense: ExpenseRow; share: number; paid: number; reason: WhyReason; }

/** "Why?" sheet: every live expense and how it affected `memberId`. */
export function explainMember(memberId: string, memberRows: MemberRow[], expenseRows: ExpenseRow[]): WhyLine[] {
  const members = memberRows.map(toLedgerMember);
  const me = members.find((m) => m.id === memberId);
  if (!me) return [];
  return liveExpenses(expenseRows)
    .sort((a, b) => Date.parse(a.spent_at) - Date.parse(b.spent_at))
    .map((row) => {
      const e = toLedgerExpense(rowToInput(row));
      const share = shares(e, members).get(memberId) ?? 0;
      const paid = row.paid_by === memberId ? row.amount_paise : 0;
      const t = e.date;
      const active = isActiveAt(me, t);
      const p = row.expense_participants?.find((x) => x.member_id === memberId);
      const included = e.scope === "ALL_ACTIVE" ? active : !!p;
      let reason: WhyReason;
      if (included) reason = p?.admin_override || (!active && e.scope === "CUSTOM") ? "admin included" : "included";
      else if (t < me.joinedAt) reason = "not yet joined";
      else if (me.leftAt !== null && t >= me.leftAt) reason = "left";
      else reason = "not selected";
      return { expense: row, share, paid, reason };
    });
}

/** ALL_ACTIVE expenses at/after `leftAt` that would stop including this member. */
export function expensesDroppedByLeaving(member: MemberRow, leftAt: string, expenseRows: ExpenseRow[]): ExpenseRow[] {
  const t = Date.parse(leftAt), joined = Date.parse(member.joined_at);
  return liveExpenses(expenseRows).filter((e) => {
    const s = Date.parse(e.spent_at);
    return e.scope === "ALL_ACTIVE" && s >= t && s >= joined;
  });
}
