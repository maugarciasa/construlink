import { describe, expect, it } from "vitest";
import { buildSCurveData } from "@/modules/dashboard/s-curve";

describe("buildSCurveData", () => {
  const today = "2026-11-05";

  it("handles empty history without budget", () => {
    const data = buildSCurveData({
      history: [],
      budgetCents: 0,
      expectedEndOn: null,
      today,
    });

    expect(data.status).toBe("no_budget");
    expect(data.hasBudget).toBe(false);
    expect(data.hasExpectedEnd).toBe(false);
    expect(data.currentActualCents).toBe(0);
    expect(data.currentPlannedCents).toBe(0);
    expect(data.points.length).toBeGreaterThanOrEqual(2);
    // Current month is marked
    const currentPoint = data.points.find((p) => p.isCurrent);
    expect(currentPoint).toBeDefined();
    expect(currentPoint?.actualCents).toBe(0);
  });

  it("calculates smooth cumulative planned curve and real cumulative spent", () => {
    const history = [
      { month: "2026-08-01", spent_cents: 10_000_00 },
      { month: "2026-09-01", spent_cents: 20_000_00 },
      { month: "2026-10-01", spent_cents: 30_000_00 },
      { month: "2026-11-01", spent_cents: 15_000_00 },
    ];
    const budgetCents = 150_000_00;
    const expectedEndOn = "2027-02-28";

    const data = buildSCurveData({
      history,
      budgetCents,
      expectedEndOn,
      today,
    });

    expect(data.hasBudget).toBe(true);
    expect(data.hasExpectedEnd).toBe(true);
    // Real cumulative total up to Nov 2026: 10k + 20k + 30k + 15k = 75k
    expect(data.currentActualCents).toBe(75_000_00);

    // Timeline: 2026-08 (start) to 2027-02 (end) -> 7 months
    expect(data.points.length).toBe(7);
    expect(data.points[0].month).toBe("2026-08-01");
    expect(data.points[data.points.length - 1].month).toBe("2027-02-01");

    // Planned cumulative curve should be non-decreasing and reach total budget at end
    for (let i = 1; i < data.points.length; i++) {
      expect(data.points[i].plannedCents).toBeGreaterThanOrEqual(data.points[i - 1].plannedCents);
    }
    expect(data.points[data.points.length - 1].plannedCents).toBe(budgetCents);

    // Future months (after 2026-11) have actualCents as null
    const futurePoint = data.points.find((p) => p.month === "2026-12-01");
    expect(futurePoint?.actualCents).toBeNull();
    expect(futurePoint?.isPast).toBe(false);

    // Current and past months have numeric actualCents
    const pastPoint = data.points.find((p) => p.month === "2026-10-01");
    expect(pastPoint?.actualCents).toBe(60_000_00);
    expect(pastPoint?.isPast).toBe(true);
  });

  it("identifies 'behind' when actual spending exceeds planned curve by >5%", () => {
    // Project started in Oct, planned budget 100k, ending Dec (3 months)
    // Month 1 planned is ~15-20%, but actual spent was 50k
    const history = [
      { month: "2026-10-01", spent_cents: 50_000_00 },
      { month: "2026-11-01", spent_cents: 30_000_00 },
    ];
    const data = buildSCurveData({
      history,
      budgetCents: 100_000_00,
      expectedEndOn: "2026-12-31",
      today: "2026-11-05",
    });

    expect(data.status).toBe("behind");
    expect(data.varianceCents).toBeGreaterThan(0);
    expect(data.variancePercent).toBeGreaterThan(5);
  });

  it("identifies 'ahead' when actual spending is under planned curve by >5%", () => {
    // Project started in Aug, expected end in Dec (5 months), budget 200k
    // In Nov, actual spent is only 10k
    const history = [
      { month: "2026-08-01", spent_cents: 2_000_00 },
      { month: "2026-09-01", spent_cents: 3_000_00 },
      { month: "2026-10-01", spent_cents: 2_000_00 },
      { month: "2026-11-01", spent_cents: 3_000_00 },
    ];
    const data = buildSCurveData({
      history,
      budgetCents: 200_000_00,
      expectedEndOn: "2026-12-31",
      today: "2026-11-05",
    });

    expect(data.status).toBe("ahead");
    expect(data.varianceCents).toBeLessThan(0);
    expect(data.variancePercent).toBeLessThan(-5);
  });

  it("handles overrun project past expected end date", () => {
    // Project was planned to end in Oct 2026, but today is Nov 2026
    const history = [
      { month: "2026-09-01", spent_cents: 40_000_00 },
      { month: "2026-10-01", spent_cents: 40_000_00 },
      { month: "2026-11-01", spent_cents: 30_000_00 },
    ];
    const data = buildSCurveData({
      history,
      budgetCents: 80_000_00,
      expectedEndOn: "2026-10-31",
      today: "2026-11-05",
    });

    // Timeline should include current month even though expectedEndOn has passed
    expect(data.points.some((p) => p.month === "2026-11-01")).toBe(true);
    // At and after Oct 2026, planned cumulative is capped at 100% of budget
    const novPoint = data.points.find((p) => p.month === "2026-11-01");
    expect(novPoint?.plannedCents).toBe(80_000_00);
    expect(novPoint?.actualCents).toBe(110_000_00);
    expect(data.status).toBe("behind");
  });

  it("generates screen-reader accessible summary text", () => {
    const data = buildSCurveData({
      history: [{ month: "2026-10-01", spent_cents: 50_000_00 }],
      budgetCents: 100_000_00,
      expectedEndOn: "2026-12-31",
      today: "2026-10-15",
    });

    expect(data.summaryText).toContain("Curva S acumulada");
    expect(data.summaryText).toContain("100.000,00");
    expect(data.summaryText).toContain("50.000,00");
  });
});
