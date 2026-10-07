import { describe, expect, it } from "vitest";
import { monthSeries } from "@/modules/expenses/totals";

describe("monthSeries", () => {
  const now = new Date("2026-10-15T12:00:00Z");
  it("returns 12 months ending at the current month, oldest first", () => {
    const series = monthSeries([], now);
    expect(series).toHaveLength(12);
    expect(series[0].month).toBe("2025-11-01");
    expect(series[11].month).toBe("2026-10-01");
  });
  it("fills missing months with zero and places known months", () => {
    const series = monthSeries([{ month: "2026-09-01", spent_cents: 15000 }], now);
    expect(series.find((s) => s.month === "2026-09-01")?.spentCents).toBe(15000);
    expect(series.find((s) => s.month === "2026-08-01")?.spentCents).toBe(0);
  });
  it("ignores rows outside the window and crosses the year boundary", () => {
    const series = monthSeries([{ month: "2024-01-01", spent_cents: 1 }], new Date("2026-01-31T23:00:00Z"));
    expect(series[0].month).toBe("2025-02-01");
    expect(series.reduce((sum, s) => sum + s.spentCents, 0)).toBe(0);
  });
  it("noon UTC of the São Paulo date keeps the month at 21h-midnight BRT on the last day", () => {
    // 2026-10-31 22:00 BRT is already 2026-11-01 01:00 UTC
    expect(monthSeries([], new Date("2026-11-01T01:00:00Z")).at(-1)?.month).toBe("2026-11-01");
    const today = new Date("2026-11-01T01:00:00Z").toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
    expect(today).toBe("2026-10-31");
    expect(monthSeries([], new Date(`${today}T12:00:00Z`)).at(-1)?.month).toBe("2026-10-01");
  });
});
