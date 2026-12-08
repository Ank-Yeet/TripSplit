// Trip-timezone calendar helpers. All pure.

const dfCache = new Map<string, Intl.DateTimeFormat>();
function df(tz: string) {
  let f = dfCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" });
    dfCache.set(tz, f);
  }
  return f;
}

/** Calendar date (YYYY-MM-DD) of instant `ms` in time zone `tz`. */
export function localDate(ms: number, tz: string): string {
  return df(tz).format(new Date(ms));
}

/** Whole days between two YYYY-MM-DD strings (b - a). */
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
}

/** 1-based trip day for an instant, in the trip's time zone. Day 1 = start_date. Can be <1 or >N. */
export function tripDay(ms: number, startDate: string, tz: string): number {
  return daysBetween(startDate, localDate(ms, tz)) + 1;
}

/** Number of days in a trip (inclusive). */
export function tripLength(startDate: string, endDate: string): number {
  return daysBetween(startDate, endDate) + 1;
}

/** Offset (minutes) of `tz` from UTC at instant `ms`, e.g. +330 for Asia/Kolkata. */
export function tzOffsetMinutes(ms: number, tz: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(new Date(ms));
  const get = (t: string) => Number(parts.find((p) => p.type === t)!.value);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return Math.round((asUtc - Math.floor(ms / 1000) * 1000) / 60000);
}

/** Instant for a wall-clock time in a zone: zonedTime("2026-12-04", 9, 0, "Asia/Kolkata"). */
export function zonedTime(date: string, hour: number, minute: number, tz: string): number {
  const guess = Date.parse(`${date}T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00Z`);
  return guess - tzOffsetMinutes(guess, tz) * 60000;
}

/** "2026-12-04" + n days. */
export function addDays(date: string, n: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
}

/** Value for <input type="datetime-local"> showing instant `ms` in the browser's local zone. */
export function toLocalInput(ms: number): string {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** Parse a datetime-local value (browser local zone) to an ISO string. */
export function fromLocalInput(v: string): string {
  return new Date(v).toISOString();
}

export function formatDateTime(iso: string | number, tz?: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: tz, day: "numeric", month: "short", hour: "numeric", minute: "2-digit",
  }).format(new Date(iso));
}

export function formatDate(iso: string | number, tz?: string): string {
  return new Intl.DateTimeFormat("en-IN", { timeZone: tz, day: "numeric", month: "short", year: "numeric" }).format(new Date(iso));
}

export function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const d = Math.floor(minutes / 1440), h = Math.floor((minutes % 1440) / 60), m = minutes % 60;
  return [d && `${d}d`, h && `${h}h`, m && `${m}m`].filter(Boolean).join(" ");
}
