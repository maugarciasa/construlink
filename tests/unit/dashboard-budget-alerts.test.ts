import { describe, expect, it } from "vitest";
import { budgetAlert, budgetPercent } from "@/modules/dashboard/budget-alerts";

describe("budgetPercent", () => {
  it("floor até 100, ceil acima, igual ao selo", () => {
    expect(budgetPercent(10_000, 9_999)).toBe(99);
    expect(budgetPercent(10_000, 7_950)).toBe(79);
    expect(budgetPercent(10_000, 10_000)).toBe(100);
    expect(budgetPercent(10_000, 10_001)).toBe(101);
    for (const spent of [8_000, 9_999, 10_001, 25_000]) expect(budgetAlert(10_000, spent)?.percent).toBe(budgetPercent(10_000, spent));
  });
});

describe("budgetAlert", () => {
  it("no alert without a planned amount, even with spending", () => {
    expect(budgetAlert(0, 0)).toBeNull();
    expect(budgetAlert(0, 50_000)).toBeNull();
  });
  it("no alert below 80%", () => {
    expect(budgetAlert(10_000, 7_999)).toBeNull();
    expect(budgetAlert(10_000, 0)).toBeNull();
  });
  it("Atenção at exactly 80%", () => {
    expect(budgetAlert(10_000, 8_000)).toEqual({ level: "warning", label: "Atenção", percent: 80 });
  });
  it("Atenção at exactly 100% (not over yet)", () => {
    expect(budgetAlert(10_000, 10_000)).toEqual({ level: "warning", label: "Atenção", percent: 100 });
  });
  it("Atenção percent never rounds up to 100", () => {
    expect(budgetAlert(10_000, 9_999)?.percent).toBe(99);
  });
  it("Estourou above 100%, percent never rounds down to 100", () => {
    expect(budgetAlert(10_000, 10_001)).toEqual({ level: "danger", label: "Estourou", percent: 101 });
    expect(budgetAlert(10_000, 25_000)).toEqual({ level: "danger", label: "Estourou", percent: 250 });
  });
  it("handles odd planned values without float drift at 80%", () => {
    expect(budgetAlert(333, 267)?.level).toBe("warning"); // 80.18%
    expect(budgetAlert(333, 266)).toBeNull(); // 79.88%
  });
});
