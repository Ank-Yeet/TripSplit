"use server";
import { dbFail, fail, isFail, logActivity, ok, parse, tripCtx } from "./context";
import { conflict } from "./conflict";
import { expenseSchema, markPaidSchema } from "@/lib/validation";
import { inactiveParticipants, validateExpense } from "@/lib/adapt";
import { supabaseServer } from "@/lib/supabase/server";
import type { ActionResult, ExpenseRow } from "@/lib/types";

/**
 * Create or update an expense. The ledger's shares() validates the split before anything is written
 * (an exact split that doesn't add up is rejected), and non-admins can't include inactive people.
 */
export async function saveExpense(input: unknown): Promise<ActionResult<{ id: string }>> {
  const p = parse(expenseSchema, input);
  if ("error" in p) return p.error;
  const v = p.data;
  const ctx = await tripCtx(v.trip_id);
  if (isFail(ctx)) return ctx;

  let existing: ExpenseRow | null = null;
  if (v.id) {
    const { data } = await ctx.supabase.from("expenses").select("*, expense_participants(*)").eq("id", v.id)
      .eq("trip_id", ctx.trip.id).maybeSingle<ExpenseRow>();
    if (!data || data.deleted_at) return fail("NOT_FOUND", "That expense was deleted by someone else.");
    if (!ctx.isAdmin && data.created_by !== ctx.me.id) return fail("FORBIDDEN", "You can only edit expenses you added.");
    existing = data;
  }

  const participants = v.scope === "CUSTOM"
    ? v.participants.map((x) => ({
        member_id: x.member_id,
        exact_paise: v.split === "exact" ? x.exact_paise ?? 0 : null,
        weight: v.split === "shares" ? x.weight ?? 1 : null,
      }))
    : [];

  try {
    validateExpense({ ...v, id: v.id ?? "new", participants }, ctx.members);
  } catch (e) {
    return fail("INVALID", (e as Error).message);
  }

  const inactive = v.scope === "CUSTOM" ? inactiveParticipants(participants.map((x) => x.member_id), v.spent_at, ctx.members) : [];
  if (inactive.length && !ctx.isAdmin) {
    const names = inactive.map((id) => ctx.members.find((m) => m.id === id)?.display_name).join(", ");
    return fail("FORBIDDEN", `Only an admin can include people who weren't on the trip at that time (${names}).`);
  }

  const fields = {
    title: v.title, amount_paise: v.amount_paise, category: v.category, spent_at: v.spent_at, paid_by: v.paid_by,
    scope: v.scope, split: v.split, is_fixed: v.is_fixed, stop_id: v.stop_id,
  };
  let id: string;
  if (existing) {
    if (v.version === undefined) return fail("INVALID", "Missing version");
    const { data, error } = await ctx.supabase.from("expenses").update({ ...fields, version: v.version + 1 })
      .eq("id", existing.id).eq("version", v.version).is("deleted_at", null).select("id");
    if (error) return dbFail(error);
    if (!data?.length) return conflict(ctx, existing.id);
    id = existing.id;
    const del = await ctx.supabase.from("expense_participants").delete().eq("expense_id", id);
    if (del.error) return dbFail(del.error);
  } else {
    const { data, error } = await ctx.supabase.from("expenses")
      .insert({ ...fields, trip_id: ctx.trip.id, created_by: ctx.me.id }).select("id").single<{ id: string }>();
    if (error) return dbFail(error);
    id = data.id;
  }
  if (participants.length) {
    const { error } = await ctx.supabase.from("expense_participants").insert(participants.map((x) => ({
      expense_id: id, ...x, admin_override: inactive.includes(x.member_id),
    })));
    if (error) return dbFail(error);
  }
  await logActivity(ctx, existing ? "expense.updated" : "expense.created", {
    id, title: v.title, amount_paise: v.amount_paise, override: inactive.length > 0,
  });
  return ok({ id });
}

async function expenseCtx(id: string) {
  const sb = await supabaseServer();
  const { data } = await sb.from("expenses").select("*").eq("id", id).maybeSingle<ExpenseRow>();
  if (!data) return fail("NOT_FOUND", "Expense not found");
  const ctx = await tripCtx(data.trip_id);
  if (isFail(ctx)) return ctx;
  if (!ctx.isAdmin && data.created_by !== ctx.me.id) return fail("FORBIDDEN", "You can only delete expenses you added.");
  return { ...ctx, expense: data };
}

/** Soft delete; undo restores it. */
export async function setExpenseDeleted(id: string, deleted: boolean): Promise<ActionResult> {
  const ctx = await expenseCtx(id);
  if (isFail(ctx)) return ctx;
  const { error } = await ctx.supabase.from("expenses")
    .update({ deleted_at: deleted ? new Date().toISOString() : null, version: ctx.expense.version + 1 }).eq("id", id);
  if (error) return dbFail(error);
  await logActivity(ctx, deleted ? "expense.deleted" : "expense.restored", { id, title: ctx.expense.title, amount_paise: ctx.expense.amount_paise });
  return ok(null);
}

/** Allowed on closed trips too. */
export async function markSettlementPaid(input: unknown): Promise<ActionResult<{ id: string }>> {
  const p = parse(markPaidSchema, input);
  if ("error" in p) return p.error;
  const ctx = await tripCtx(p.data.trip_id, { requireActive: false });
  if (isFail(ctx)) return ctx;
  const ids = new Set(ctx.members.map((m) => m.id));
  if (!ids.has(p.data.from_member) || !ids.has(p.data.to_member)) return fail("INVALID", "Unknown member");
  const { data, error } = await ctx.supabase.from("settlements_paid").insert(p.data).select("id").single<{ id: string }>();
  if (error) return dbFail(error);
  const n = (id: string) => ctx.members.find((m) => m.id === id)?.display_name;
  await logActivity(ctx, "settlement.paid", { from: n(p.data.from_member), to: n(p.data.to_member), amount_paise: p.data.amount_paise });
  return ok({ id: data.id });
}

export async function unmarkSettlementPaid(tripId: string, id: string): Promise<ActionResult> {
  const ctx = await tripCtx(tripId, { requireActive: false });
  if (isFail(ctx)) return ctx;
  const { error } = await ctx.supabase.from("settlements_paid").delete().eq("id", id).eq("trip_id", tripId);
  if (error) return dbFail(error);
  await logActivity(ctx, "settlement.unpaid", { id });
  return ok(null);
}
