import { describe, expect, it } from "vitest";
import { centsForChart, formatCents, formatCivilDate } from "../../src/modules/dashboard/format";

describe("exact dashboard formatting", () => {
  it("formats negative and very large cents without Number conversion", () => {
    expect(formatCents("1234567890123456789")).toBe("R$ 12.345.678.901.234.567,89");
    expect(formatCents("-5")).toBe("−R$ 0,05");
    expect(() => formatCents("01")).toThrow();
  });

  it("allows a chart conversion only inside the safe integer range", () => {
    expect(centsForChart("500")).toBe(5);
    expect(centsForChart("9007199254740992")).toBeNull();
    expect(centsForChart("12.5")).toBeNull();
  });

  it("formats civil dates locally and rejects impossible dates", () => {
    expect(formatCivilDate("2026-09-28")).toContain("28");
    expect(() => formatCivilDate("2026-02-30")).toThrow();
  });
});
