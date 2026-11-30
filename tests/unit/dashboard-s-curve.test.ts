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
    expect(data.currentActualCents).toBe(75_000_00);

    expect(data.points.length).toBe(7);
    expect(data.points[0].month).toBe("2026-08-01");
    expect(data.points[data.points.length - 1].month).toBe("2027-02-01");

    for (let i = 1; i < data.points.length; i++) {
      expect(data.points[i].plannedCents).toBeGreaterThanOrEqual(data.points[i - 1].plannedCents);
    }
    expect(data.points[data.points.length - 1].plannedCents).toBe(budgetCents);

    const futurePoint = data.points.find((p) => p.month === "2026-12-01");
    expect(futurePoint?.actualCents).toBeNull();
    expect(futurePoint?.isPast).toBe(false);

    const pastPoint = data.points.find((p) => p.month === "2026-10-01");
    expect(pastPoint?.actualCents).toBe(60_000_00);
    expect(pastPoint?.isPast).toBe(true);
  });

  it("identifies 'behind' when actual spending exceeds planned curve by >5%", () => {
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

  it("identifies 'on_track' when actual spending is within ±5% of planned curve", () => {
    // 2-month project (2026-10 to 2026-11)
    // Month 1 (10/26): t = 1/2 = 0.5 -> planned is 50% = 50,000
    // Month 2 (11/26): t = 2/2 = 1.0 -> planned is 100% = 100,000
    // Actual spent in month 1: 50,000; month 2: 51,000 -> total 101,000 (+1% difference)
    const history = [
      { month: "2026-10-01", spent_cents: 50_000_00 },
      { month: "2026-11-01", spent_cents: 51_000_00 },
    ];
    const data = buildSCurveData({
      history,
      budgetCents: 100_000_00,
      expectedEndOn: "2026-11-30",
      today: "2026-11-05",
    });

    expect(data.status).toBe("on_track");
    expect(Math.abs(data.variancePercent)).toBeLessThanOrEqual(5);
  });

  it("handles overrun project past expected end date", () => {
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

    expect(data.points.some((p) => p.month === "2026-11-01")).toBe(true);
    const novPoint = data.points.find((p) => p.month === "2026-11-01");
    expect(novPoint?.plannedCents).toBe(80_000_00);
    expect(novPoint?.actualCents).toBe(110_000_00);
    expect(data.status).toBe("behind");
  });

  it("handles project with budget but no expectedEndOn", () => {
    const history = [
      { month: "2026-10-01", spent_cents: 20_000_00 },
      { month: "2026-11-01", spent_cents: 10_000_00 },
    ];
    const data = buildSCurveData({
      history,
      budgetCents: 100_000_00,
      expectedEndOn: null,
      today: "2026-11-05",
    });

    expect(data.hasBudget).toBe(true);
    expect(data.hasExpectedEnd).toBe(false);
    expect(data.points.length).toBeGreaterThanOrEqual(6);
    expect(data.currentActualCents).toBe(30_000_00);
  });

  it("handles history with gaps maintaining cumulative plateau", () => {
    // Expense in Aug and Oct, Sept had 0 expenses
    const history = [
      { month: "2026-08-01", spent_cents: 20_000_00 },
      { month: "2026-10-01", spent_cents: 30_000_00 },
    ];
    const data = buildSCurveData({
      history,
      budgetCents: 100_000_00,
      expectedEndOn: "2026-12-31",
      today: "2026-11-05",
    });

    const augPoint = data.points.find((p) => p.month === "2026-08-01");
    const sepPoint = data.points.find((p) => p.month === "2026-09-01");
    const octPoint = data.points.find((p) => p.month === "2026-10-01");

    expect(augPoint?.actualCents).toBe(20_000_00);
    expect(sepPoint?.actualCents).toBe(20_000_00); // flat plateau
    expect(octPoint?.actualCents).toBe(50_000_00);
  });

  it("aggregates multiple history entries for the same month", () => {
    const history = [
      { month: "2026-11-01", spent_cents: 10_000_00 },
      { month: "2026-11-01", spent_cents: 15_000_00 },
    ];
    const data = buildSCurveData({
      history,
      budgetCents: 100_000_00,
      expectedEndOn: "2026-12-31",
      today: "2026-11-05",
    });

    expect(data.currentActualCents).toBe(25_000_00);
  });

  it("defensively clamps negative budget to 0", () => {
    const data = buildSCurveData({
      history: [],
      budgetCents: -50_000,
      expectedEndOn: null,
      today,
    });

    expect(data.totalBudgetCents).toBe(0);
    expect(data.hasBudget).toBe(false);
    expect(data.status).toBe("no_budget");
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

  it("reaches 100% planned budget inside a single-month work ending in the current month", () => {
    const data = buildSCurveData({
      history: [{ month: "2026-10-01", spent_cents: 25_000_00 }],
      budgetCents: 100_000_00,
      expectedEndOn: "2026-10-31",
      today: "2026-10-15",
    });

    expect(data.points).toHaveLength(2);
    expect(data.points[0].plannedCents).toBe(100_000_00);
    expect(data.currentPlannedCents).toBe(100_000_00);
  });
});
