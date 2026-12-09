import { z } from "zod";
import { CATEGORIES, TRAVEL_MODES } from "./types";

const uuid = z.uuid();
const iso = z.iso.datetime({ offset: true });
const day = z.iso.date();
const name = (max: number, label: string) =>
  z.string().trim().min(1, `${label} is required`).max(max, `${label} must be at most ${max} characters`);

export const displayNameSchema = name(40, "Name");

export const createTripSchema = z.object({
  name: name(80, "Trip name"),
  origin: name(80, "Origin"),
  destination: name(80, "Destination"),
  start_date: day,
  end_date: day,
  base_currency: z.string().trim().length(3, "Use a 3-letter currency code").toUpperCase().default("INR"),
  timezone: z.string().trim().min(1).default("Asia/Kolkata"),
  display_name: displayNameSchema,
}).refine((v) => v.end_date >= v.start_date, { message: "End date must be on or after the start date", path: ["end_date"] });

export const updateTripSchema = z.object({
  trip_id: uuid, version: z.int(),
  name: name(80, "Trip name"), start_date: day, end_date: day,
}).refine((v) => v.end_date >= v.start_date, { message: "End date must be on or after the start date", path: ["end_date"] });

export const joinSchema = z.object({ code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{6}$/, "Codes are 6 letters/numbers"), display_name: displayNameSchema });

export const placeholderSchema = z.object({ trip_id: uuid, display_name: displayNameSchema, joined_at: iso });
export const markLeftSchema = z.object({ member_id: uuid, version: z.int(), left_at: iso.nullable() });
export const roleSchema = z.object({ member_id: uuid, version: z.int(), role: z.enum(["admin", "member"]) });
export const profileSchema = z.object({
  member_id: uuid, version: z.int(), display_name: displayNameSchema,
  upi_id: z.string().trim().max(60).regex(/^$|^[\w.\-]+@[\w.\-]+$/, "UPI IDs look like name@bank").nullable(),
});

export const addStopSchema = z.object({
  trip_id: uuid, name: name(80, "Stop name"),
  /** undefined = append at end; null = insert first; id = insert right after that stop */
  after_id: uuid.nullable().optional(),
});
export const updateStopSchema = z.object({
  stop_id: uuid, version: z.int(), name: name(80, "Stop name"),
  arrive_at: iso.nullable(), depart_at: iso.nullable(),
  stay_minutes: z.int().min(0).max(60 * 24 * 365).nullable(),
  notes: z.string().trim().max(500).nullable(),
}).refine((v) => !v.arrive_at || !v.depart_at || v.depart_at >= v.arrive_at, {
  message: "Departure must be after arrival", path: ["depart_at"],
});
export const moveStopSchema = z.object({ stop_id: uuid, version: z.int(), after_id: uuid.nullable() });
export const reorderStopsSchema = z.object({
  trip_id: uuid, from: z.array(uuid).min(2).max(100), order: z.array(uuid).min(2).max(100), saved_km: z.number().min(0).max(100000),
});
export const legSchema = z.object({ trip_id: uuid, from_stop: uuid, to_stop: uuid, mode: z.enum(TRAVEL_MODES) });

export const participantSchema = z.object({
  member_id: uuid,
  exact_paise: z.int().min(0).nullable().optional(),
  weight: z.int().min(1).max(1000).nullable().optional(),
});

export const expenseSchema = z.object({
  trip_id: uuid,
  id: uuid.optional(),
  version: z.int().optional(),
  title: name(80, "Title"),
  amount_paise: z.int("Amount must be a whole number of paise").positive("Amount must be more than zero").max(1e12, "Amount is too large"),
  category: z.enum(CATEGORIES),
  spent_at: iso,
  paid_by: uuid,
  scope: z.enum(["ALL_ACTIVE", "CUSTOM"]),
  split: z.enum(["equal", "exact", "shares"]),
  is_fixed: z.boolean().default(false),
  stop_id: uuid.nullable().default(null),
  participants: z.array(participantSchema).default([]),
}).refine((v) => v.split === "equal" || v.scope === "CUSTOM", {
  message: "Exact and shares splits need an explicit list of people", path: ["split"],
}).refine((v) => v.scope === "ALL_ACTIVE" || v.participants.length > 0, {
  message: "Pick at least one person to split with", path: ["participants"],
}).refine((v) => new Set(v.participants.map((p) => p.member_id)).size === v.participants.length, {
  message: "A person is listed twice", path: ["participants"],
});
export type ExpenseFormInput = z.input<typeof expenseSchema>;

export const markPaidSchema = z.object({ trip_id: uuid, from_member: uuid, to_member: uuid, amount_paise: z.int().positive() });

export function firstIssue(err: z.ZodError): string {
  return err.issues[0]?.message ?? "Invalid input";
}
