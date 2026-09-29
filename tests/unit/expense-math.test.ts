import { describe, expect, it } from "vitest";
import { calculateLineCents, parseExpenseDecimal } from "../../src/modules/finance/expense-math";

describe("exact expense math", () => {
  it("parses comma decimals without accepting ambiguous thousands", () => {
    expect(parseExpenseDecimal("10,250000", "quantity")).toBe("10.250000");
    expect(() => parseExpenseDecimal("1.000,00", "price")).toThrow();
  });

  it("calculates and rounds quantity times unit price in integer arithmetic", () => {
    expect(calculateLineCents("3", "0.333333")).toBe(BigInt(100));
    expect(calculateLineCents("2.5", "12.34")).toBe(BigInt(3085));
    expect(calculateLineCents("0.000001", "0.01")).toBe(BigInt(0));
  });

  it("rejects line totals outside int64 cents", () => {
    expect(() => calculateLineCents("999999999999", "999999999999")).toThrow(RangeError);
  });
});
