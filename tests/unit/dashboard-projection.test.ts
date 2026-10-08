import { describe, expect, it } from "vitest";
import { projectFinalCost } from "@/modules/dashboard/projection";

const months = (entries: Record<string, number>) => Object.entries(entries).map(([month, spentCents]) => ({ month, spentCents }));

describe("projectFinalCost", () => {
  const today = "2026-10-07";

  it("null without an expected end date", () => {
    expect(projectFinalCost({ spentCents: 1000, months: months({ "2026-09-01": 1000 }), today, expectedEndOn: null })).toBeNull();
  });

  it("null when the end date is today or already passed", () => {
    const base = { spentCents: 1000, months: months({ "2026-09-01": 1000 }), today };
    expect(projectFinalCost({ ...base, expectedEndOn: today })).toBeNull();
    expect(projectFinalCost({ ...base, expectedEndOn: "2026-09-30" })).toBeNull();
  });

  it("null without history", () => {
    expect(projectFinalCost({ spentCents: 0, months: [], today, expectedEndOn: "2027-01-07" })).toBeNull();
    expect(projectFinalCost({ spentCents: 0, months: months({ "2026-09-01": 0 }), today, expectedEndOn: "2027-01-07" })).toBeNull();
  });

  it("null when spending only started this month (no closed month yet)", () => {
    expect(projectFinalCost({ spentCents: 5000, months: months({ "2026-10-01": 5000 }), today, expectedEndOn: "2027-01-07" })).toBeNull();
  });

  it("averages the last 3 closed months and ignores the current one", () => {
    const result = projectFinalCost({
      spentCents: 100_000,
      months: months({ "2026-05-01": 999_999, "2026-07-01": 30_000, "2026-08-01": 0, "2026-09-01": 60_000, "2026-10-01": 10_000 }),
      today,
      expectedEndOn: "2027-01-07",
    });
    expect(result?.monthlyAverageCents).toBe(30_000);
    // 92 days ≈ 3.02 months
    expect(result?.remainingMonths).toBeCloseTo(92 / (365.25 / 12), 6);
    expect(result?.projectedCents).toBe(100_000 + Math.round(30_000 * (92 / (365.25 / 12))));
  });

  it("with 1 closed month of history, averages only that month", () => {
    const result = projectFinalCost({
      spentCents: 70_000,
      months: months({ "2026-09-01": 60_000, "2026-10-01": 10_000 }),
      today,
      expectedEndOn: "2026-11-07",
    });
    expect(result?.monthlyAverageCents).toBe(60_000);
    expect(result?.projectedCents).toBe(70_000 + Math.round(60_000 * (31 / (365.25 / 12))));
  });

  it("crosses the year boundary", () => {
    const result = projectFinalCost({
      spentCents: 30_000,
      months: months({ "2025-11-01": 10_000, "2025-12-01": 20_000 }),
      today: "2026-01-15",
      expectedEndOn: "2026-02-15",
    });
    expect(result?.monthlyAverageCents).toBe(15_000);
  });
});
