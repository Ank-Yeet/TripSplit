import { describe, it, expect } from "vitest";
import { formatMoney, paiseToDecimalString, parseToPaise } from "./money";
import { localDate, tripDay, zonedTime, tripLength } from "./dates";
import { byPosition, planInsert } from "./positions";

describe("money", () => {
  it("parses rupee strings to integer paise without floats", () => {
    expect(parseToPaise("₹1,234.50")).toBe(123450);
    expect(parseToPaise("1234.5")).toBe(123450);
    expect(parseToPaise("1,23,456")).toBe(12345600);
    expect(parseToPaise("0.1")).toBe(10);
    expect(parseToPaise(".05")).toBe(5);
    expect(parseToPaise("33.33")).toBe(3333);
    expect(parseToPaise("19.99")).toBe(1999); // 19.99*100 = 1998.9999… in floats
    expect(parseToPaise("1.005")).toBeNull();
    expect(parseToPaise("abc")).toBeNull();
    expect(parseToPaise("-5")).toBeNull();
    expect(parseToPaise("")).toBeNull();
  });
  it("formats paise exactly", () => {
    expect(paiseToDecimalString(3334)).toBe("33.34");
    expect(paiseToDecimalString(-5)).toBe("-0.05");
    expect(formatMoney(12345600)).toBe("₹1,23,456.00");
    expect(formatMoney(290000)).toBe("₹2,900.00");
  });
});

describe("dates", () => {
  const tz = "Asia/Kolkata";
  it("computes trip day in the trip time zone", () => {
    // 2026-12-03 20:00 UTC = 2026-12-04 01:30 IST → Day 4 when trip starts 2026-12-01
    expect(localDate(Date.UTC(2026, 11, 3, 20), tz)).toBe("2026-12-04");
    expect(tripDay(Date.UTC(2026, 11, 3, 20), "2026-12-01", tz)).toBe(4);
    expect(tripDay(Date.UTC(2026, 11, 1, 0), "2026-12-01", tz)).toBe(1);
  });
  it("builds zoned wall-clock instants", () => {
    expect(new Date(zonedTime("2026-12-04", 9, 0, tz)).toISOString()).toBe("2026-12-04T03:30:00.000Z");
    expect(tripLength("2026-12-01", "2026-12-06")).toBe(6);
  });
});

describe("positions", () => {
  it("inserts between neighbours", () => {
    const s = [{ id: "a", position: "a0" }, { id: "b", position: "a1" }];
    const p = planInsert(s, 1);
    expect(p.updates).toEqual([]);
    expect(p.position > "a0" && p.position < "a1").toBe(true);
  });
  it("orders duplicate positions by id and repairs collisions on insert", () => {
    // Two clients inserted at the same spot → same position, id breaks the tie.
    const s = [{ id: "a", position: "a0" }, { id: "x2", position: "a0V" }, { id: "x1", position: "a0V" }, { id: "b", position: "a1" }]
      .sort(byPosition);
    expect(s.map((r) => r.id)).toEqual(["a", "x1", "x2", "b"]);
    const plan = planInsert(s, 2); // between x1 and x2
    const after = s.map((r) => ({ ...r, position: plan.updates.find((u) => u.id === r.id)?.position ?? r.position }))
      .concat({ id: "new", position: plan.position }).sort(byPosition);
    expect(after.map((r) => r.id)).toEqual(["a", "x1", "new", "x2", "b"]);
  });
  it("appends at the end and start", () => {
    const s = [{ id: "a", position: "a0" }];
    expect(planInsert(s, 1).position > "a0").toBe(true);
    expect(planInsert(s, 0).position < "a0").toBe(true);
    expect(planInsert([], 0).position).toBe("a0");
  });
});
