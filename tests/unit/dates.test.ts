import { describe, expect, it } from "vitest";
import { isISODate, MONTH_PATTERN, monthlyDueDates, monthRange } from "../../src/lib/dates";

describe("monthlyDueDates", () => {
  it("clamps each due date to the last civil day of its month", () => {
    expect(monthlyDueDates("2027-01-31", 3)).toEqual([
      "2027-01-31",
      "2027-02-28",
      "2027-03-31",
    ]);
  });

  it("handles leap years and preserves the original day after short months", () => {
    expect(monthlyDueDates("2028-01-31", 3)).toEqual([
      "2028-01-31",
      "2028-02-29",
      "2028-03-31",
    ]);
  });

  it("rolls monthly dates across a year boundary", () => {
    expect(monthlyDueDates("2027-12-31", 3)).toEqual([
      "2027-12-31",
      "2028-01-31",
      "2028-02-29",
    ]);
  });

  it("rejects invalid civil dates and non-positive counts", () => {
    expect(() => monthlyDueDates("2027-02-29", 2)).toThrow();
    expect(() => monthlyDueDates("0000-01-01", 2)).toThrow();
    expect(() => monthlyDueDates("2027-1-01", 2)).toThrow();
    expect(() => monthlyDueDates("2027-01-01", 0)).toThrow();
  });

  it("rejects counts above 1200", () => {
    expect(monthlyDueDates("2027-01-01", 1200)).toHaveLength(1200);
    expect(() => monthlyDueDates("2027-01-01", 1201)).toThrow(/1200/);
  });

  it("validates strict Gregorian ISO civil dates", () => {
    expect(isISODate("2000-02-29")).toBe(true);
    expect(isISODate("1900-02-29")).toBe(false);
    expect(isISODate("0000-01-01")).toBe(false);
    expect(isISODate("2027-2-01")).toBe(false);
  });
});

describe("monthRange", () => {
  it("returns the half-open range of the month, crossing the year in December", () => {
    expect(monthRange("2026-10")).toEqual({ from: "2026-10-01", to: "2026-11-01" });
    expect(monthRange("2026-12")).toEqual({ from: "2026-12-01", to: "2027-01-01" });
  });
  it("accepts only months 01 to 12", () => {
    expect(MONTH_PATTERN.test("2026-12")).toBe(true);
    expect(MONTH_PATTERN.test("2026-13")).toBe(false);
  });
});
