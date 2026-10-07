import { describe, expect, it } from "vitest";
import { parseBRL, splitInstallments } from "../../src/lib/money";

describe("parseBRL", () => {
  it("parses Brazilian decimal and grouping separators exactly", () => {
    expect(parseBRL("1.234,56")).toBe(BigInt("123456"));
    expect(parseBRL("R$ 1.234,56")).toBe(BigInt("123456"));
    expect(parseBRL("1234,56")).toBe(BigInt("123456"));
    expect(parseBRL("1234")).toBe(BigInt("123400"));
  });

  it("rejects invalid, ambiguous, and over-precision values", () => {
    for (const text of ["NaN", "1,234.56", "12,", "1.23", "1,234", "1,001"]) {
      expect(() => parseBRL(text), text).toThrow();
    }
  });

  it("rejects values outside signed bigint cents range", () => {
    expect(() => parseBRL("92.233.720.368.547.758,08")).toThrow(/limite/i);
  });

  it("accepts the signed int64 lower boundary exactly", () => {
    expect(parseBRL("-92.233.720.368.547.758,08")).toBe(BigInt("-9223372036854775808"));
  });

  it("limits raw input to 128 characters before trimming", () => {
    expect(parseBRL(`${" ".repeat(127)}1`)).toBe(BigInt("100"));
    expect(() => parseBRL(`${" ".repeat(128)}1`)).toThrow(/128/);
  });
});

describe("splitInstallments", () => {
  it("distributes remainder cents to the first installments", () => {
    expect(splitInstallments(BigInt("100"), 3)).toEqual([BigInt("34"), BigInt("33"), BigInt("33")]);
  });

  it("preserves the exact total across a range of totals and counts", () => {
    for (let total = BigInt(1); total <= BigInt(79); total += BigInt(1)) {
      for (let count = 1; count <= 12; count += 1) {
        if (BigInt(count) > total) continue;
        const parts = splitInstallments(total, count);
        expect(parts.reduce((sum, part) => sum + part, BigInt(0))).toBe(total);
        expect(parts.every((part) => part > BigInt(0))).toBe(true);
        const smallest = parts.reduce((a, b) => (a < b ? a : b));
        const largest = parts.reduce((a, b) => (a > b ? a : b));
        expect(largest - smallest).toBeLessThanOrEqual(BigInt(1));
      }
    }
  });

  it("rejects non-positive totals and counts and impossible positive splits", () => {
    expect(() => splitInstallments(BigInt(0), 1)).toThrow();
    expect(() => splitInstallments(BigInt(-1), 1)).toThrow();
    expect(() => splitInstallments(BigInt(1), 0)).toThrow();
    expect(() => splitInstallments(BigInt(1), 2)).toThrow();
  });

  it("rejects installment counts above 1200", () => {
    expect(splitInstallments(BigInt("1200"), 1200)).toHaveLength(1200);
    expect(() => splitInstallments(BigInt("1201"), 1201)).toThrow(/1200/);
  });

  it("enforces the positive signed int64 total range", () => {
    expect(splitInstallments(BigInt("9223372036854775807"), 1)).toEqual([
      BigInt("9223372036854775807"),
    ]);
    expect(() => splitInstallments(BigInt("9223372036854775808"), 1)).toThrow(/int64/i);
  });
});
