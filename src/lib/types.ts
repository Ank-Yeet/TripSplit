// Row shapes as returned by Supabase (snake_case). bigint columns arrive as JSON numbers.

export type TripStatus = "active" | "closed";
export type MemberRole = "admin" | "member";
export type TravelMode = "car" | "bus" | "train" | "flight" | "bike" | "walk";
export type Category = "stay" | "food" | "transport" | "activities" | "shopping" | "other";
export type Scope = "ALL_ACTIVE" | "CUSTOM";
export type SplitType = "equal" | "exact" | "shares";

export const TRAVEL_MODES: TravelMode[] = ["car", "bus", "train", "flight", "bike", "walk"];
export const CATEGORIES: Category[] = ["stay", "food", "transport", "activities", "shopping", "other"];

export interface TripRow {
  id: string; name: string; start_date: string; end_date: string;
  base_currency: string; timezone: string; status: TripStatus; join_code: string;
  created_by: string; closed_at: string | null; version: number; created_at: string;
}
export interface MemberRow {
  id: string; trip_id: string; user_id: string | null; display_name: string; role: MemberRole;
  joined_at: string; left_at: string | null; upi_id: string | null; version: number;
}
export interface StopRow {
  id: string; trip_id: string; name: string; position: string;
  lat: number | null; lng: number | null; arrive_at: string | null; depart_at: string | null;
  stay_minutes: number | null; notes: string | null; version: number; created_at: string;
}
export interface LegRow {
  trip_id: string; from_stop: string; to_stop: string; mode: TravelMode; notes: string | null; updated_at: string;
}
export interface ParticipantRow {
  expense_id: string; member_id: string; exact_paise: number | null; weight: number | null; admin_override: boolean;
}
export interface ExpenseRow {
  id: string; trip_id: string; title: string; amount_paise: number; category: Category; spent_at: string;
  paid_by: string; scope: Scope; split: SplitType; is_fixed: boolean; stop_id: string | null;
  created_by: string; version: number; created_at: string; deleted_at: string | null;
  expense_participants: ParticipantRow[];
}
export interface SettlementPaidRow {
  id: string; trip_id: string; from_member: string; to_member: string; amount_paise: number; paid_at: string;
}
export interface ActivityRow {
  id: number; trip_id: string; actor: string | null; kind: string; payload: Record<string, unknown>; created_at: string;
}

/** Result of every server action. */
export type ActionResult<T = null> =
  | { ok: true; data: T }
  | { ok: false; code: "INVALID" | "FORBIDDEN" | "CONFLICT" | "CLOSED" | "NOT_FOUND" | "AUTH" | "ERROR"; message: string };
