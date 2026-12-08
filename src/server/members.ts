"use server";
import { dbFail, fail, isFail, logActivity, ok, parse, tripCtx } from "./context";
import { conflict } from "./conflict";
import { markLeftSchema, placeholderSchema, profileSchema, roleSchema } from "@/lib/validation";
import type { ActionResult, MemberRow } from "@/lib/types";
import { supabaseServer } from "@/lib/supabase/server";

async function memberTrip(memberId: string, admin: boolean) {
  // Members are readable only inside your own trips, so this also authorises.
  const sb = await supabaseServer();
  const { data } = await sb.from("members").select("trip_id").eq("id", memberId).maybeSingle<{ trip_id: string }>();
  if (!data) return fail("NOT_FOUND", "Member not found");
  return tripCtx(data.trip_id, { requireAdmin: admin });
}

export async function addPlaceholder(input: unknown): Promise<ActionResult<{ id: string }>> {
  const p = parse(placeholderSchema, input);
  if ("error" in p) return p.error;
  const ctx = await tripCtx(p.data.trip_id, { requireAdmin: true });
  if (isFail(ctx)) return ctx;
  if (ctx.members.some((m) => m.display_name.toLowerCase() === p.data.display_name.toLowerCase()))
    return fail("INVALID", "Someone in this trip already has that name");
  const { data, error } = await ctx.supabase.from("members")
    .insert({ trip_id: ctx.trip.id, display_name: p.data.display_name, joined_at: p.data.joined_at, user_id: null })
    .select("id").single<{ id: string }>();
  if (error) return dbFail(error);
  await logActivity(ctx, "member.added", { id: data.id, name: p.data.display_name });
  return ok({ id: data.id });
}

export async function setLeftAt(input: unknown): Promise<ActionResult> {
  const p = parse(markLeftSchema, input);
  if ("error" in p) return p.error;
  const ctx = await memberTrip(p.data.member_id, true);
  if (isFail(ctx)) return ctx;
  const m = ctx.members.find((x) => x.id === p.data.member_id)!;
  if (p.data.left_at && Date.parse(p.data.left_at) <= Date.parse(m.joined_at))
    return fail("INVALID", "They can't leave before they joined");
  const { data, error } = await ctx.supabase.from("members")
    .update({ left_at: p.data.left_at, version: p.data.version + 1 })
    .eq("id", m.id).eq("version", p.data.version).select("id");
  if (error) return dbFail(error);
  if (!data?.length) return conflict(ctx, m.id);
  await logActivity(ctx, p.data.left_at ? "member.left" : "member.returned", { id: m.id, name: m.display_name, left_at: p.data.left_at });
  return ok(null);
}

export async function setRole(input: unknown): Promise<ActionResult> {
  const p = parse(roleSchema, input);
  if ("error" in p) return p.error;
  const ctx = await memberTrip(p.data.member_id, true);
  if (isFail(ctx)) return ctx;
  const m = ctx.members.find((x) => x.id === p.data.member_id)!;
  if (p.data.role === "member" && ctx.members.filter((x) => x.role === "admin").length <= 1 && m.role === "admin")
    return fail("INVALID", "A trip needs at least one admin");
  if (p.data.role === "admin" && !m.user_id) return fail("INVALID", "Placeholders can't be admins until they join");
  const { data, error } = await ctx.supabase.from("members")
    .update({ role: p.data.role, version: p.data.version + 1 })
    .eq("id", m.id).eq("version", p.data.version).select("id");
  if (error) return dbFail(error);
  if (!data?.length) return conflict(ctx, m.id);
  await logActivity(ctx, "member.role", { id: m.id, name: m.display_name, role: p.data.role });
  return ok(null);
}

export async function updateProfile(input: unknown): Promise<ActionResult> {
  const p = parse(profileSchema, input);
  if ("error" in p) return p.error;
  const ctx = await memberTrip(p.data.member_id, false);
  if (isFail(ctx)) return ctx;
  const m = ctx.members.find((x) => x.id === p.data.member_id) as MemberRow;
  if (m.user_id !== ctx.user.id && !ctx.isAdmin) return fail("FORBIDDEN", "You can only edit your own profile.");
  const { data, error } = await ctx.supabase.from("members")
    .update({ display_name: p.data.display_name, upi_id: p.data.upi_id || null, version: p.data.version + 1 })
    .eq("id", m.id).eq("version", p.data.version).select("id");
  if (error) return dbFail(error);
  if (!data?.length) return conflict(ctx, m.id);
  await logActivity(ctx, "member.updated", { id: m.id, name: p.data.display_name });
  return ok(null);
}
