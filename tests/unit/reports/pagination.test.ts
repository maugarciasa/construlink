import { describe, expect, it } from "vitest";
import { collectReportEvents, REPORT_EVENT_PAGE_SIZE } from "../../../src/modules/reports/pagination";
import type { FinancialActivityRow } from "../../../src/modules/finance/activity";

function event(index: number): FinancialActivityRow {
  const id = `45000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`;
  return {
    id, eventId: id, occurredOn: "2026-09-28", type: "record_expense", description: `Evento ${index}`,
    counterparty: null, commitmentCents: "1", recognizedCents: "1", paidCents: "0", cashCents: "0",
  };
}

describe("report event pagination", () => {
  it("loads every page until the final partial page", async () => {
    const offsets: number[] = [];
    const result = await collectReportEvents(async (offset) => {
      offsets.push(offset);
      return Array.from({ length: offset === 0 ? REPORT_EVENT_PAGE_SIZE : 2 }, (_, index) => event(offset + index));
    });
    expect(offsets).toEqual([0, 100]);
    expect(result.events).toHaveLength(102);
    expect(result.truncated).toBe(false);
  });

  it("marks the output when the hard limit stops another full page", async () => {
    const result = await collectReportEvents(async (offset) => Array.from({ length: REPORT_EVENT_PAGE_SIZE }, (_, index) => event(offset + index)), 200);
    expect(result.events).toHaveLength(200);
    expect(result.truncated).toBe(true);
  });
});
