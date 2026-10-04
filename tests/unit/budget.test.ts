import { describe, expect, it } from "vitest";
import {
  formatCents,
  formatDecimalForInput,
  formatDecimalInput,
  formatUnitPrice,
  formatUnitPriceForInput,
  parseDecimalInput,
} from "../../src/modules/budget/format";

describe("exact budget formatting", () => {
  it("formats signed cents without converting the amount to a number", () => {
    expect(formatCents("1")).toBe("R$ 0,01");
    expect(formatCents("123456789012345678")).toBe("R$ 1.234.567.890.123.456,78");
    expect(formatCents("-5")).toBe("-R$ 0,05");
  });

  it("normalizes Brazilian decimal input without changing its exact digits", () => {
    expect(parseDecimalInput(" 0,500000 ")).toBe("0.500000");
    expect(parseDecimalInput("0.015")).toBe("0.015");
    expect(formatDecimalInput("0.500000")).toBe("0,5");
    expect(formatDecimalInput("12345.670000")).toBe("12.345,67");
    expect(() => parseDecimalInput("1.234,56")).toThrow(/decimal/i);
  });

  it("formats input values without thousands separators for safe form re-submission", () => {
    expect(formatDecimalForInput("1500.000000")).toBe("1500");
    expect(parseDecimalInput(formatDecimalForInput("1500.000000"))).toBe("1500");
    expect(formatDecimalForInput("12345.670000")).toBe("12345,67");
    expect(parseDecimalInput(formatDecimalForInput("12345.670000"))).toBe("12345.67");
    expect(formatUnitPriceForInput("1500.000000")).toBe("1500,00");
    expect(parseDecimalInput(formatUnitPriceForInput("1500.000000"))).toBe("1500.00");
    expect(formatUnitPriceForInput("0.500000")).toBe("0,50");
    expect(parseDecimalInput(formatUnitPriceForInput("0.500000"))).toBe("0.50");
  });

  it("shows fractional unit prices with enough digits to remain distinguishable", () => {
    expect(formatUnitPrice("0.015000")).toBe("R$ 0,015");
    expect(formatUnitPrice("12.500000")).toBe("R$ 12,50");
    expect(formatUnitPrice("0")).toBe("R$ 0,00");
  });
});
