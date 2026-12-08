import "server-only";
import type { PostgrestError, SupabaseClient, User } from "@supabase/supabase-js";
import type { z } from "zod";
import { supabaseServer } from "@/lib/supabase/server";
import { supabaseConfigured } from "@/lib/supabase/env";
import type { ActionResult, MemberRow, TripRow } from "@/lib/types";
import { firstIssue } from "@/lib/validation";

export type Fail = Extract<ActionResult, { ok: false }>;
export const fail = (code: Fail["code"], message: string): Fail => ({ ok: false, code, message });
export const ok = <T>(data: T): ActionResult<T> => ({ ok: true, data });

export function parse<S extends z.ZodType>(schema: S, input: unknown): { data: z.output<S> } | { error: Fail } {
  const r = schema.safeParse(input);
  return r.success ? { data: r.data } : { error: fail("INVALID", firstIssue(r.error)) };
}

export function dbFail(e: PostgrestError | Error | null, fallback = "Something went wrong. Please try again."): Fail {
  const code = (e as PostgrestError | null)?.code;
  const msg = e?.message ?? fallback;
  if (code === "42501" || /row-level security/i.test(msg)) return fail("FORBIDDEN", "You don't have permission to do that.");
  if (code === "P0002") return fail("NOT_FOUND", msg);
  if (code === "P0001" || code === "22023" || code === "23514") return fail("INVALID", msg);
  console.error("[db]", code, msg);
  return fail("ERROR", fallback);
}

export async function getUser(): Promise<{ supabase: SupabaseClient; user: User } | Fail> {
  if (!supabaseConfigured()) return fail("ERROR", "The server isn't connected to a database yet.");
  const supabase = await supabaseServer();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return fail("AUTH", "Your session expired. Reload the page to sign in again.");
  return { supabase, user: data.user };
}

export interface TripCtx {
  supabase: SupabaseClient; user: User; trip: TripRow; me: MemberRow; isAdmin: boolean; members: MemberRow[];
}

/** Loads the trip and the caller's membership. RLS already hides trips the user isn't in. */
export async function tripCtx(tripId: string, opts: { requireActive?: boolean; requireAdmin?: boolean } = {}): Promise<TripCtx | Fail> {
  const u = await getUser();
  if ("ok" in u) return u;
  const { supabase, user } = u;
  const [{ data: trip }, { data: members, error }] = await Promise.all([
    supabase.from("trips").select("*").eq("id", tripId).maybeSingle<TripRow>(),
    supabase.from("members").select("*").eq("trip_id", tripId).returns<MemberRow[]>(),
  ]);
  if (error) return dbFail(error);
  if (!trip) return fail("NOT_FOUND", "Trip not found, or you're not a member of it.");
  const me = members?.find((m) => m.user_id === user.id);
  if (!me) return fail("FORBIDDEN", "You're not a member of this trip.");
  const isAdmin = me.role === "admin";
  if (opts.requireActive !== false && trip.status === "closed")
    return fail("CLOSED", "This trip is closed. Ask an admin to reopen it to make changes.");
  if (opts.requireAdmin && !isAdmin) return fail("FORBIDDEN", "Only a trip admin can do that.");
  return { supabase, user, trip, me, isAdmin, members: members ?? [] };
}

export const isFail = (x: unknown): x is Fail => typeof x === "object" && x !== null && (x as Fail).ok === false;

export async function logActivity(ctx: Pick<TripCtx, "supabase" | "trip" | "me">, kind: string, payload: Record<string, unknown> = {}) {
  const { error } = await ctx.supabase.from("activity").insert({ trip_id: ctx.trip.id, actor: ctx.me.id, kind, payload });
  if (error) console.error("[activity]", error.message);
}

export const CONFLICT_MSG = (who?: string) =>
  `${who ?? "Someone"} just changed this — reloaded latest`;
