"use client";
import { createContext, useContext } from "react";
import type { TripData } from "@/hooks/use-trip";
import type { MemberRow, TripRow } from "@/lib/types";
import { tripDay } from "@/lib/dates";
import { toast } from "sonner";
import type { ActionResult } from "@/lib/types";

export type Ctx = Omit<TripData, "trip" | "me"> & { trip: TripRow; me: MemberRow; userId: string };
const TripCtx = createContext<Ctx | null>(null);
export const TripProvider = TripCtx.Provider;

export function useTrip(): Ctx {
  const c = useContext(TripCtx);
  if (!c) throw new Error("useTrip outside TripProvider");
  return c;
}

export function useHelpers() {
  const t = useTrip();
  const name = (id: string | null | undefined) => t.members.find((m) => m.id === id)?.display_name ?? "Someone";
  const day = (iso: string) => tripDay(Date.parse(iso), t.trip.start_date, t.trip.timezone);
  return { name, day, currency: t.trip.base_currency };
}

/** Result-to-toast helper used by every mutation in the UI. */
export function report<T>(r: ActionResult<T>, success?: string): r is { ok: true; data: T } {
  if (r.ok) { if (success) toast.success(success); return true; }
  if (r.code === "CONFLICT") toast.warning(r.message);
  else toast.error(r.message);
  return false;
}
