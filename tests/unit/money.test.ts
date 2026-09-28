import { describe, expect, it } from "vitest";
import { parseBRL, splitInstallments } from "../../src/lib/money";
import {
  decimalUnitPriceSchema,
  financialCommandEnvelopeSchema,
  moneySchema,
  nonNegativeMoneySchema,
  positiveMoneySchema,
  quantitySchema,
} from "../../src/modules/finance/schemas";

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

describe("financial money schemas", () => {
  it("accepts exact cent strings within PostgreSQL bigint range", () => {
    expect(moneySchema.parse("9223372036854775807")).toBe("9223372036854775807");
    expect(moneySchema.parse("-9223372036854775808")).toBe("-9223372036854775808");
    expect(positiveMoneySchema.parse("1")).toBe("1");
    expect(nonNegativeMoneySchema.parse("0")).toBe("0");
    expect(nonNegativeMoneySchema.safeParse("-1").success).toBe(false);
    expect(moneySchema.safeParse("01").success).toBe(false);
    expect(moneySchema.safeParse("1.00").success).toBe(false);
    expect(moneySchema.safeParse("9223372036854775808").success).toBe(false);
    expect(moneySchema.safeParse("-9223372036854775809").success).toBe(false);
    expect(moneySchema.safeParse("1".repeat(21)).success).toBe(false);
  });

  it("validates decimal unit prices separately at six fractional places", () => {
    expect(decimalUnitPriceSchema.parse("0.000001")).toBe("0.000001");
    expect(decimalUnitPriceSchema.parse("999999999999.999999")).toBe("999999999999.999999");
    expect(decimalUnitPriceSchema.safeParse("0.0000001").success).toBe(false);
    expect(decimalUnitPriceSchema.safeParse("1000000000000.000000").success).toBe(false);
  });

  it("validates positive quantities within numeric(18,6)", () => {
    expect(quantitySchema.parse("0.000001")).toBe("0.000001");
    expect(quantitySchema.parse("999999999999.999999")).toBe("999999999999.999999");
    for (const value of ["0", "0.000000", "-1", "1.0000001", "1000000000000"]) {
      expect(quantitySchema.safeParse(value).success, value).toBe(false);
    }
  });

  it("validates versioned financial command envelopes", () => {
    expect(financialCommandEnvelopeSchema.parse({ type: "pay", version: 1 })).toEqual({
      type: "pay",
      version: 1,
    });
    expect(financialCommandEnvelopeSchema.safeParse({ type: "pay", version: 2 }).success).toBe(false);
    expect(financialCommandEnvelopeSchema.safeParse({ type: "made_up", version: 1 }).success).toBe(false);
  });
});
