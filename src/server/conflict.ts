import "server-only";
import { CONFLICT_MSG, fail, type Fail, type TripCtx } from "./context";

/** CONFLICT result naming whoever last touched the row (from the activity log). */
export async function conflict(ctx: TripCtx, entityId: string): Promise<Fail> {
  const { data } = await ctx.supabase.from("activity").select("actor").eq("trip_id", ctx.trip.id)
    .eq("payload->>id", entityId).order("id", { ascending: false }).limit(1).maybeSingle<{ actor: string | null }>();
  const who = data?.actor ? ctx.members.find((m) => m.id === data.actor)?.display_name : undefined;
  return fail("CONFLICT", CONFLICT_MSG(who && data?.actor !== ctx.me.id ? who : undefined));
}
