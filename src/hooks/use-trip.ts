"use client";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabaseBrowser } from "@/lib/supabase/client";
import { byPosition } from "@/lib/positions";
import { computeLedger } from "@/lib/adapt";
import type { ActivityRow, ExpenseRow, LegRow, MemberRow, SettlementPaidRow, StopRow, TripRow } from "@/lib/types";

export const tripKeys = {
  all: (id: string) => ["trip", id] as const,
  trip: (id: string) => ["trip", id, "trip"] as const,
  members: (id: string) => ["trip", id, "members"] as const,
  stops: (id: string) => ["trip", id, "stops"] as const,
  legs: (id: string) => ["trip", id, "legs"] as const,
  expenses: (id: string) => ["trip", id, "expenses"] as const,
  settlements: (id: string) => ["trip", id, "settlements"] as const,
  activity: (id: string) => ["trip", id, "activity"] as const,
};

async function q<T>(p: PromiseLike<{ data: T | null; error: { message: string } | null }>): Promise<T> {
  const { data, error } = await p;
  if (error) throw new Error(error.message);
  if (data === null) throw new Error("Not found");
  return data;
}

export function useTripData(tripId: string, userId: string) {
  const sb = supabaseBrowser();
  const trip = useQuery({ queryKey: tripKeys.trip(tripId), queryFn: () => q<TripRow>(sb.from("trips").select("*").eq("id", tripId).maybeSingle()) });
  const members = useQuery({
    queryKey: tripKeys.members(tripId),
    queryFn: async () => (await q<MemberRow[]>(sb.from("members").select("*").eq("trip_id", tripId)))
      .sort((a, b) => a.joined_at.localeCompare(b.joined_at) || a.id.localeCompare(b.id)),
  });
  const stops = useQuery({
    queryKey: tripKeys.stops(tripId),
    queryFn: async () => (await q<StopRow[]>(sb.from("stops").select("*").eq("trip_id", tripId))).sort(byPosition),
  });
  const legs = useQuery({ queryKey: tripKeys.legs(tripId), queryFn: () => q<LegRow[]>(sb.from("legs").select("*").eq("trip_id", tripId)) });
  const expenses = useQuery({
    queryKey: tripKeys.expenses(tripId),
    queryFn: async () => (await q<ExpenseRow[]>(sb.from("expenses").select("*, expense_participants(*)").eq("trip_id", tripId)))
      .sort((a, b) => b.spent_at.localeCompare(a.spent_at) || b.created_at.localeCompare(a.created_at)),
  });
  const settlements = useQuery({
    queryKey: tripKeys.settlements(tripId),
    queryFn: () => q<SettlementPaidRow[]>(sb.from("settlements_paid").select("*").eq("trip_id", tripId).order("paid_at")),
  });
  const activity = useQuery({
    queryKey: tripKeys.activity(tripId),
    queryFn: () => q<ActivityRow[]>(sb.from("activity").select("*").eq("trip_id", tripId).order("id", { ascending: false }).limit(100)),
  });

  const all = [trip, members, stops, legs, expenses, settlements];
  const isLoading = all.some((x) => x.isPending);
  const error = all.find((x) => x.error)?.error ?? null;
  const me = members.data?.find((m) => m.user_id === userId) ?? null;

  const ledger = useMemo(() => {
    if (!members.data || !expenses.data) return null;
    try { return computeLedger(members.data, expenses.data); } catch { return null; }
  }, [members.data, expenses.data]);

  return {
    trip: trip.data, members: members.data ?? [], stops: stops.data ?? [], legs: legs.data ?? [],
    expenses: expenses.data ?? [], settlements: settlements.data ?? [], activity: activity.data ?? [],
    me, isAdmin: me?.role === "admin", readOnly: trip.data?.status === "closed", ledger,
    isLoading, error, refetch: () => all.forEach((x) => x.refetch()),
  };
}
export type TripData = ReturnType<typeof useTripData>;

export interface PresenceUser { member_id: string; name: string; }

/** One channel per trip: postgres_changes → invalidate queries; presence → who's viewing. */
export function useTripRealtime(tripId: string, me: { id: string; display_name: string } | null) {
  const qc = useQueryClient();
  const [online, setOnline] = useState<PresenceUser[]>([]);
  const meId = me?.id, meName = me?.display_name;
  useEffect(() => {
    const sb = supabaseBrowser();
    const filter = `trip_id=eq.${tripId}`;
    const inv = (key: readonly unknown[]) => () => qc.invalidateQueries({ queryKey: key });
    const ch = sb.channel(`trip:${tripId}`, { config: { presence: { key: meId ?? "anon" } } });
    ch.on("postgres_changes", { event: "*", schema: "public", table: "trips", filter: `id=eq.${tripId}` }, inv(tripKeys.trip(tripId)))
      .on("postgres_changes", { event: "*", schema: "public", table: "members", filter }, inv(tripKeys.members(tripId)))
      .on("postgres_changes", { event: "*", schema: "public", table: "stops", filter }, () => {
        qc.invalidateQueries({ queryKey: tripKeys.stops(tripId) });
        qc.invalidateQueries({ queryKey: tripKeys.legs(tripId) });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "legs", filter }, inv(tripKeys.legs(tripId)))
      .on("postgres_changes", { event: "*", schema: "public", table: "expenses", filter }, inv(tripKeys.expenses(tripId)))
      .on("postgres_changes", { event: "*", schema: "public", table: "expense_participants", filter }, inv(tripKeys.expenses(tripId)))
      .on("postgres_changes", { event: "*", schema: "public", table: "settlements_paid", filter }, inv(tripKeys.settlements(tripId)))
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "activity", filter }, inv(tripKeys.activity(tripId)))
      .on("presence", { event: "sync" }, () => {
        const state = ch.presenceState<PresenceUser>();
        const seen = new Map<string, PresenceUser>();
        Object.values(state).flat().forEach((p) => p.member_id && seen.set(p.member_id, { member_id: p.member_id, name: p.name }));
        setOnline([...seen.values()]);
      })
      .subscribe(async (status) => {
        if (status === "SUBSCRIBED" && meId) await ch.track({ member_id: meId, name: meName });
      });
    return () => { sb.removeChannel(ch); };
  }, [tripId, meId, meName, qc]);
  return online;
}
