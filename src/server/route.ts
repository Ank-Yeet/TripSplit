"use server";
import { dbFail, fail, isFail, logActivity, ok, parse, tripCtx, type TripCtx } from "./context";
import { conflict } from "./conflict";
import { addStopSchema, legSchema, moveStopSchema, reorderStopsSchema, updateStopSchema } from "@/lib/validation";
import { byPosition, indexAfter, planInsert } from "@/lib/positions";
import { generateNKeysBetween } from "fractional-indexing";
import { supabaseServer } from "@/lib/supabase/server";
import type { ActionResult, LegRow, StopRow } from "@/lib/types";

async function sortedStops(ctx: TripCtx): Promise<StopRow[]> {
  const { data } = await ctx.supabase.from("stops").select("*").eq("trip_id", ctx.trip.id).returns<StopRow[]>();
  return (data ?? []).sort(byPosition);
}

/** New neighbours (prev → X → next) inherit prev→next's mode when that leg exists and theirs don't. */
async function inheritLegs(ctx: TripCtx, prev: StopRow | undefined, x: string, next: StopRow | undefined) {
  if (!prev || !next) return;
  const { data } = await ctx.supabase.from("legs").select("mode").eq("from_stop", prev.id).eq("to_stop", next.id)
    .maybeSingle<Pick<LegRow, "mode">>();
  if (!data) return;
  await ctx.supabase.from("legs").upsert([
    { trip_id: ctx.trip.id, from_stop: prev.id, to_stop: x, mode: data.mode },
    { trip_id: ctx.trip.id, from_stop: x, to_stop: next.id, mode: data.mode },
  ], { onConflict: "from_stop,to_stop", ignoreDuplicates: true });
}

async function applyRekeys(ctx: TripCtx, stops: StopRow[], updates: { id: string; position: string }[]) {
  for (const u of updates) {
    const s = stops.find((x) => x.id === u.id)!;
    await ctx.supabase.from("stops").update({ position: u.position, version: s.version + 1 }).eq("id", u.id);
  }
}

export async function addStop(input: unknown): Promise<ActionResult<{ id: string }>> {
  const p = parse(addStopSchema, input);
  if ("error" in p) return p.error;
  const ctx = await tripCtx(p.data.trip_id);
  if (isFail(ctx)) return ctx;
  const stops = await sortedStops(ctx);
  if (stops.length >= 100) return fail("INVALID", "That's a lot of stops! The limit is 100.");
  const index = p.data.after_id === undefined ? stops.length : indexAfter(stops, p.data.after_id);
  const plan = planInsert(stops, index);
  await applyRekeys(ctx, stops, plan.updates);
  const { data, error } = await ctx.supabase.from("stops")
    .insert({ trip_id: ctx.trip.id, name: p.data.name, position: plan.position }).select("id").single<{ id: string }>();
  if (error) return dbFail(error);
  await inheritLegs(ctx, stops[index - 1], data.id, stops[index]);
  await logActivity(ctx, "stop.added", {
    id: data.id, name: p.data.name, after: stops[index - 1]?.name ?? null, before: stops[index]?.name ?? null,
  });
  return ok({ id: data.id });
}

export async function updateStop(input: unknown): Promise<ActionResult> {
  const p = parse(updateStopSchema, input);
  if ("error" in p) return p.error;
  const ctx = await stopCtx(p.data.stop_id);
  if (isFail(ctx)) return ctx;
  const { stop } = ctx;
  const v = p.data;
  const stay = v.arrive_at && v.depart_at
    ? Math.round((Date.parse(v.depart_at) - Date.parse(v.arrive_at)) / 60000)
    : v.stay_minutes;
  const renamed = v.name !== stop.name;
  const { data, error } = await ctx.supabase.from("stops").update({
    name: v.name, arrive_at: v.arrive_at, depart_at: v.depart_at, stay_minutes: stay, notes: v.notes || null,
    ...(renamed ? { lat: null, lng: null } : {}), version: v.version + 1,
  }).eq("id", stop.id).eq("version", v.version).select("id");
  if (error) return dbFail(error);
  if (!data?.length) return conflict(ctx, stop.id);
  await logActivity(ctx, "stop.updated", { id: stop.id, name: v.name });
  return ok(null);
}

export async function removeStop(stopId: string): Promise<ActionResult> {
  const ctx = await stopCtx(stopId);
  if (isFail(ctx)) return ctx;
  const { error } = await ctx.supabase.from("stops").delete().eq("id", stopId);
  if (error) return dbFail(error);
  await logActivity(ctx, "stop.removed", { id: stopId, name: ctx.stop.name });
  return ok(null);
}

export async function moveStop(input: unknown): Promise<ActionResult> {
  const p = parse(moveStopSchema, input);
  if ("error" in p) return p.error;
  const ctx = await stopCtx(p.data.stop_id);
  if (isFail(ctx)) return ctx;
  const others = (await sortedStops(ctx)).filter((s) => s.id !== p.data.stop_id);
  const index = indexAfter(others, p.data.after_id);
  const plan = planInsert(others, index);
  const { data, error } = await ctx.supabase.from("stops")
    .update({ position: plan.position, version: p.data.version + 1 })
    .eq("id", p.data.stop_id).eq("version", p.data.version).select("id");
  if (error) return dbFail(error);
  if (!data?.length) return conflict(ctx, p.data.stop_id);
  await applyRekeys(ctx, others, plan.updates);
  await inheritLegs(ctx, others[index - 1], p.data.stop_id, others[index]);
  await logActivity(ctx, "stop.moved", { id: p.data.stop_id, name: ctx.stop.name, after: others[index - 1]?.name ?? null });
  return ok(null);
}

/** Apply a whole new stop order (from "Optimise route"). Rejected if the route changed since the client looked. */
export async function reorderStops(input: unknown): Promise<ActionResult> {
  const p = parse(reorderStopsSchema, input);
  if ("error" in p) return p.error;
  const ctx = await tripCtx(p.data.trip_id);
  if (isFail(ctx)) return ctx;
  const stops = await sortedStops(ctx);
  const same = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i]);
  if (!same(stops.map((s) => s.id), p.data.from))
    return fail("CONFLICT", "Someone changed the route while you were optimising. We reloaded it, so try again.");
  if (!same([...p.data.order].sort(), [...p.data.from].sort())) return fail("INVALID", "The new order must contain every stop exactly once");
  const keys = generateNKeysBetween(null, null, p.data.order.length);
  for (const [i, id] of p.data.order.entries()) {
    const s = stops.find((x) => x.id === id)!;
    const { error } = await ctx.supabase.from("stops").update({ position: keys[i], version: s.version + 1 }).eq("id", id);
    if (error) return dbFail(error);
  }
  await logActivity(ctx, "route.optimised", { saved_km: Math.round(p.data.saved_km) });
  return ok(null);
}

export async function setLegMode(input: unknown): Promise<ActionResult> {
  const p = parse(legSchema, input);
  if ("error" in p) return p.error;
  const ctx = await tripCtx(p.data.trip_id);
  if (isFail(ctx)) return ctx;
  const { data: pair } = await ctx.supabase.from("stops").select("id, name").in("id", [p.data.from_stop, p.data.to_stop])
    .eq("trip_id", ctx.trip.id);
  if ((pair ?? []).length !== 2) return fail("NOT_FOUND", "One of those stops was removed. Reloaded the route.");
  const { error } = await ctx.supabase.from("legs").upsert({
    trip_id: ctx.trip.id, from_stop: p.data.from_stop, to_stop: p.data.to_stop, mode: p.data.mode, updated_at: new Date().toISOString(),
  }, { onConflict: "from_stop,to_stop" });
  if (error) return dbFail(error);
  const n = (id: string) => pair!.find((s) => s.id === id)?.name;
  await logActivity(ctx, "leg.mode", { from: n(p.data.from_stop), to: n(p.data.to_stop), mode: p.data.mode });
  return ok(null);
}

/** Cache geocoding results on the stop so the map only geocodes once. */
export async function saveStopCoords(stopId: string, lat: number, lng: number): Promise<ActionResult> {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return fail("INVALID", "Bad coordinates");
  const sb = await supabaseServer();
  const { error } = await sb.from("stops").update({ lat, lng }).eq("id", stopId).is("lat", null);
  if (error) return dbFail(error);
  return ok(null);
}

async function stopCtx(stopId: string) {
  const sb = await supabaseServer();
  const { data: stop } = await sb.from("stops").select("*").eq("id", stopId).maybeSingle<StopRow>();
  if (!stop) return fail("NOT_FOUND", "That stop was removed by someone else.");
  const ctx = await tripCtx(stop.trip_id);
  if (isFail(ctx)) return ctx;
  return { ...ctx, stop };
}
