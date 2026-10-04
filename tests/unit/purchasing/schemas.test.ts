import { describe, expect, it } from "vitest";
import { allocateAdjustmentCents, calculateLineCents, priceQuoteForCommitment } from "../../../src/modules/purchasing/math";
import { centsInput, decimalInput, deliveryInputSchema, quoteInputSchema } from "../../../src/modules/purchasing/schemas";

const quote = {
  counterpartyId: "a1000000-0000-4000-8000-000000000001",
  title: "Cotação de bloco",
  quotedOn: "2026-09-28",
  expiresOn: null,
  expectedDeliveryOn: null,
  paymentTerms: "30 dias",
  freightCents: "1000",
  discountCents: "500",
  items: [{ scopeItemId: "a2000000-0000-4000-8000-000000000001", quantity: "10", unitPrice: "2.500000" }],
};

describe("purchasing schemas and exact allocation", () => {
  it("calculates line values in integer cents without binary floating point", () => {
    expect(calculateLineCents("3", "0.005")).toBe("2");
    expect(calculateLineCents("0.000001", "10000")).toBe("1");
    expect(() => calculateLineCents("1", "0.001")).toThrow();
  });

  it("allocates adjustment cents exactly with stable largest-remainder ties", () => {
    expect(allocateAdjustmentCents([100, 100, 100], 2)).toEqual([1, 1, 0]);
    expect(allocateAdjustmentCents([1, 3], 2)).toEqual([1, 1]);
    expect(allocateAdjustmentCents([100, 300], 400)).toEqual([100, 300]);
  });

  it("allocates freight and discount exactly and returns finance-compatible unit prices", () => {
    const priced = priceQuoteForCommitment([
      { quantity: "1", unitPrice: "10" },
      { quantity: "3", unitPrice: "10" },
    ], "101", "100");

    expect(priced.map(({ grossCents, freightCents, discountCents, netCents }) => ({
      grossCents, freightCents, discountCents, netCents,
    }))).toEqual([
      { grossCents: "1000", freightCents: "25", discountCents: "25", netCents: "1000" },
      { grossCents: "3000", freightCents: "76", discountCents: "75", netCents: "3001" },
    ]);
    expect(priced.reduce((sum, line) => sum + BigInt(line.netCents), BigInt(0))).toBe(BigInt(4001));
    expect(priced.map(({ quantity, effectiveUnitPrice }) => calculateLineCents(quantity, effectiveUnitPrice)))
      .toEqual(priced.map(({ netCents }) => netCents));
  });

  it("rejects an adjustment allocation that the existing finance item contract cannot represent", () => {
    expect(() => priceQuoteForCommitment([
      { quantity: "1", unitPrice: "1" },
      { quantity: "1", unitPrice: "1" },
    ], "0", "199"))
      .toThrow("Quote line must retain a positive exact cent amount");
    expect(() => priceQuoteForCommitment([{ quantity: "999999999999", unitPrice: "1" }], "0", "1"))
      .toThrow("Quote line amount cannot be represented by numeric(18,6) unit price");
  });

  it("accepts a coherent quote and rejects duplicate scope lines or discounts above subtotal", () => {
    expect(quoteInputSchema.safeParse(quote).success).toBe(true);
    expect(quoteInputSchema.safeParse({ ...quote, discountCents: "3000" }).success).toBe(true);
    expect(quoteInputSchema.safeParse({ ...quote, items: [...quote.items, quote.items[0]] }).success).toBe(false);
    expect(quoteInputSchema.safeParse({ ...quote, discountCents: "3501" }).success).toBe(false);
  });

  it("rejects invalid money and repeated delivery items", () => {
    expect(quoteInputSchema.safeParse({ ...quote, freightCents: "01" }).success).toBe(false);
    expect(deliveryInputSchema.safeParse({
      occurredOn: "2026-09-28",
      notes: "Entrega parcial",
      items: [
        { orderItemId: "a3000000-0000-4000-8000-000000000001", quantity: "1" },
        { orderItemId: "a3000000-0000-4000-8000-000000000001", quantity: "1" },
      ],
    }).success).toBe(false);
  });

  it("normalizes pt-BR formatted decimals with thousands separators", () => {
    expect(decimalInput("1.500,00")).toBe("1500.00");
    expect(decimalInput("1500,00")).toBe("1500.00");
    expect(decimalInput("1500")).toBe("1500");
    expect(calculateLineCents(decimalInput("2"), decimalInput("1.500,00"))).toBe("300000");
  });

  it("parses centsInput correctly and handles empty or zero values", () => {
    const empty = "";
    const whitespace = "   ";
    expect(centsInput("0")).toBe("0");
    expect(centsInput("0,00")).toBe("0");
    expect(centsInput("150,50")).toBe("15050");
    expect(centsInput("R$ 1.500,00")).toBe("150000");
    expect(centsInput(empty || "0")).toBe("0");
    expect(centsInput(whitespace.trim() || "0")).toBe("0");
  });
});
