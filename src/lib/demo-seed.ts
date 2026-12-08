// The PS sample scenario, used both by tests and by "Try the demo trip".
import { addDays, zonedTime } from "./dates";
import type { Category, Scope, SplitType, TravelMode } from "./types";

export type DemoKey = "aman" | "riya" | "karan" | "neha";

export interface DemoExpense {
  key: string; title: string; amount_paise: number; category: Category; day: number; hour: number;
  paid_by: DemoKey; scope: Scope; split: SplitType; is_fixed: boolean; participants?: DemoKey[]; stop?: string;
}

export const DEMO_TZ = "Asia/Kolkata";
export const DEMO_TRIP_NAME = "Rajasthan Trip";

export const DEMO_MEMBERS: { key: DemoKey; name: string; role: "admin" | "member"; joinDay: number; joinHour: number; upi?: string }[] = [
  { key: "aman", name: "Aman", role: "admin", joinDay: 1, joinHour: 0, upi: "aman@okdemo" },
  { key: "riya", name: "Riya", role: "member", joinDay: 1, joinHour: 0 },
  { key: "karan", name: "Karan", role: "member", joinDay: 1, joinHour: 0 },
  { key: "neha", name: "Neha", role: "member", joinDay: 4, joinHour: 9 }, // joins Day 4 morning
];

export const DEMO_STOPS: { key: string; name: string; lat: number; lng: number; arriveDay?: number; departDay?: number; notes?: string }[] = [
  { key: "delhi", name: "Delhi", lat: 28.6139, lng: 77.209, departDay: 1 },
  { key: "jaipur", name: "Jaipur", lat: 26.9124, lng: 75.7873, arriveDay: 1, departDay: 3, notes: "Amber Fort, Hawa Mahal" },
  { key: "ajmer", name: "Ajmer", lat: 26.4499, lng: 74.6399, arriveDay: 3, departDay: 3, notes: "Inserted on Day 3" },
  { key: "pushkar", name: "Pushkar", lat: 26.4897, lng: 74.5511, arriveDay: 3, departDay: 4 },
  { key: "udaipur", name: "Udaipur", lat: 24.5854, lng: 73.7125, arriveDay: 4, departDay: 6, notes: "Lake Pichola" },
];

/** Legs by stop key pair. Jaipur→Pushkar stays as history: removing Ajmer restores it. */
export const DEMO_LEGS: { from: string; to: string; mode: TravelMode }[] = [
  { from: "delhi", to: "jaipur", mode: "train" },
  { from: "jaipur", to: "pushkar", mode: "car" },
  { from: "jaipur", to: "ajmer", mode: "car" },
  { from: "ajmer", to: "pushkar", mode: "car" },
  { from: "pushkar", to: "udaipur", mode: "bus" },
];

const R = (r: number) => r * 100;

/** Exactly the PS scenario. Expected: Aman +4900, Riya −1700, Karan −2900, Neha −300. */
export const DEMO_CORE_EXPENSES: DemoExpense[] = [
  { key: "hotel", title: "Jaipur hotel (3 nights)", amount_paise: R(9000), category: "stay", day: 1, hour: 14,
    paid_by: "aman", scope: "CUSTOM", split: "equal", is_fixed: true, participants: ["aman", "riya", "karan"], stop: "jaipur" },
  { key: "dinner", title: "Dinner at Chokhi Dhani", amount_paise: R(2400), category: "food", day: 2, hour: 20,
    paid_by: "riya", scope: "ALL_ACTIVE", split: "equal", is_fixed: false, stop: "jaipur" },
  { key: "scooter", title: "Scooter rental", amount_paise: R(1200), category: "transport", day: 4, hour: 11,
    paid_by: "karan", scope: "ALL_ACTIVE", split: "equal", is_fixed: false, stop: "pushkar" },
];

/**
 * Extra expenses for nicer charts. Each group is balanced (every active person pays exactly their own
 * equal share), so net balances and the settlement stay identical to the PS scenario.
 */
export const DEMO_EXTRA_EXPENSES: DemoExpense[] = [
  // Days 1–3: Aman, Riya, Karan active → each consumes ₹1,500 and pays ₹1,500.
  { key: "train", title: "Train tickets Delhi → Jaipur", amount_paise: R(1500), category: "transport", day: 1, hour: 7,
    paid_by: "karan", scope: "ALL_ACTIVE", split: "equal", is_fixed: false, stop: "delhi" },
  { key: "amber", title: "Amber Fort entry", amount_paise: R(900), category: "activities", day: 2, hour: 10,
    paid_by: "aman", scope: "ALL_ACTIVE", split: "equal", is_fixed: false, stop: "jaipur" },
  { key: "bazaar", title: "Lunch near Johari Bazaar", amount_paise: R(1500), category: "food", day: 2, hour: 13,
    paid_by: "riya", scope: "ALL_ACTIVE", split: "equal", is_fixed: false, stop: "jaipur" },
  { key: "cab", title: "Cab Jaipur → Ajmer → Pushkar", amount_paise: R(600), category: "transport", day: 3, hour: 9,
    paid_by: "aman", scope: "ALL_ACTIVE", split: "equal", is_fixed: false, stop: "ajmer" },
  // Days 4–5: all four active → each consumes ₹1,000 and pays ₹1,000.
  { key: "bus", title: "Bus Pushkar → Udaipur", amount_paise: R(1000), category: "transport", day: 4, hour: 17,
    paid_by: "riya", scope: "ALL_ACTIVE", split: "equal", is_fixed: false, stop: "pushkar" },
  { key: "boat", title: "Lake Pichola boat ride", amount_paise: R(1000), category: "activities", day: 5, hour: 10,
    paid_by: "neha", scope: "ALL_ACTIVE", split: "equal", is_fixed: false, stop: "udaipur" },
  { key: "palace", title: "City Palace tickets", amount_paise: R(1000), category: "activities", day: 5, hour: 12,
    paid_by: "aman", scope: "ALL_ACTIVE", split: "equal", is_fixed: false, stop: "udaipur" },
  { key: "dalbaati", title: "Dal baati dinner", amount_paise: R(1000), category: "food", day: 5, hour: 20,
    paid_by: "karan", scope: "ALL_ACTIVE", split: "equal", is_fixed: false, stop: "udaipur" },
];

/** Concrete instants for a demo trip starting on `startDate` (YYYY-MM-DD). */
export function demoTimeline(startDate: string, tz = DEMO_TZ) {
  const at = (day: number, hour: number) => new Date(zonedTime(addDays(startDate, day - 1), hour, 0, tz)).toISOString();
  return {
    at,
    endDate: addDays(startDate, 5),
    members: DEMO_MEMBERS.map((m) => ({ ...m, joined_at: at(m.joinDay, m.joinHour) })),
    stops: DEMO_STOPS.map((s) => ({
      ...s,
      arrive_at: s.arriveDay ? at(s.arriveDay, 12) : null,
      depart_at: s.departDay ? at(s.departDay, 9) : null,
    })),
    expenses: [...DEMO_CORE_EXPENSES, ...DEMO_EXTRA_EXPENSES].map((e) => ({ ...e, spent_at: at(e.day, e.hour) })),
  };
}
