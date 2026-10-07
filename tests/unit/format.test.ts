import { describe, expect, it } from "vitest";
import { centsToInput, formatBRL, formatBRLCompact, formatDateBR, formatMonthBR, formatMonthShortBR, todayISO } from "@/lib/format";
import { parseBRL } from "@/lib/money";

describe("format", () => {
  it("formats cents as BRL", () => {
    expect(formatBRL(123456).replace(/\s/g, " ")).toBe("R$ 1.234,56");
    expect(formatBRL(0).replace(/\s/g, " ")).toBe("R$ 0,00");
    expect(formatBRLCompact(1_234_567).replace(/\s/g, " ")).toBe("R$ 12,3 mil");
    expect(formatBRLCompact(95_000).replace(/\s/g, " ")).toBe("R$ 950");
  });
  it("formats dates and months", () => {
    expect(formatDateBR("2026-10-07")).toBe("07/10/2026");
    expect(formatMonthBR("2026-10-01")).toBe("10/2026");
    expect(formatMonthShortBR("2026-10-01")).toBe("out/26");
    expect(formatMonthShortBR("2027-01-01")).toBe("jan/27");
  });
  it("round-trips cents through the form input text", () => {
    for (const cents of [1, 99, 100, 123456, 100_000_000_000]) {
      expect(Number(parseBRL(centsToInput(cents)))).toBe(cents);
    }
  });
  it("todayISO is a valid ISO date", () => {
    expect(todayISO()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
