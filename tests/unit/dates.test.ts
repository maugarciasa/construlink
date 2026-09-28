import { describe, expect, it } from "vitest";
import { isISODate, monthlyDueDates } from "../../src/lib/dates";
import { isoDateSchema } from "../../src/modules/finance/schemas";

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
    expect(isoDateSchema.parse("2000-02-29")).toBe("2000-02-29");
    expect(isoDateSchema.safeParse("1900-02-29").success).toBe(false);
    expect(isISODate("0000-01-01")).toBe(false);
    expect(isoDateSchema.safeParse("0000-01-01").success).toBe(false);
    expect(isoDateSchema.safeParse("2027-2-01").success).toBe(false);
  });
});
