import { describe, expect, it } from "vitest";
import {
  receiptItemExtractionSchema,
  receiptExtractionOutputSchema,
  receiptExtractionJsonSchema,
  type ReceiptExtractionOutput,
} from "@/modules/assistant/schemas";

describe("Receipt extraction schemas", () => {
  it("validates a full receipt extraction payload", () => {
    const valid = {
      counterpartyName: "Depósito Construção & Cia",
      counterpartyDocument: "12.345.678/0001-90",
      issueDate: "2026-09-29",
      totalCents: 15450,
      items: [
        {
          description: "Saco de cimento CP-II 50kg",
          quantity: 3,
          unit: "sc",
          unitPriceCents: 3500,
          totalCents: 10500,
        },
        {
          description: "Areia média lavada m3",
          quantity: 1,
          unit: "m3",
          unitPriceCents: 4950,
          totalCents: 4950,
        },
      ],
      notes: "Cupom fiscal 004821",
    };
    const parsed = receiptExtractionOutputSchema.safeParse(valid);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      const output: ReceiptExtractionOutput = parsed.data;
      expect(output.totalCents).toBe(15450);
      expect(output.items).toHaveLength(2);
      expect(output.notes).toBe("Cupom fiscal 004821");
    }
  });

  it("handles nullable fields and default values", () => {
    const payloadWithNulls = {
      counterpartyName: null,
      counterpartyDocument: null,
      issueDate: null,
      totalCents: 5000,
      items: [
        {
          description: "Prego 18x27",
          quantity: 1,
          unitPriceCents: 5000,
          totalCents: 5000,
        },
      ],
    };
    const parsed = receiptExtractionOutputSchema.safeParse(payloadWithNulls);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.counterpartyName).toBeNull();
      expect(parsed.data.counterpartyDocument).toBeNull();
      expect(parsed.data.issueDate).toBeNull();
      expect(parsed.data.notes).toBe("");
      expect(parsed.data.items[0].unit).toBe("un");
    }
  });

  it("rejects non-integer or negative cents", () => {
    const invalidFloat = {
      counterpartyName: "Loja",
      issueDate: "2026-09-29",
      totalCents: 10.5,
      items: [
        {
          description: "Item",
          quantity: 1,
          unit: "un",
          unitPriceCents: 10.5,
          totalCents: 10.5,
        },
      ],
    };
    expect(receiptExtractionOutputSchema.safeParse(invalidFloat).success).toBe(false);

    const invalidNegative = {
      counterpartyName: "Loja",
      issueDate: "2026-09-29",
      totalCents: -100,
      items: [
        {
          description: "Item",
          quantity: 1,
          unit: "un",
          unitPriceCents: -50,
          totalCents: -50,
        },
      ],
    };
    expect(receiptExtractionOutputSchema.safeParse(invalidNegative).success).toBe(false);
  });

  it("rejects empty items array", () => {
    const noItems = {
      counterpartyName: "Loja",
      issueDate: "2026-09-29",
      totalCents: 1000,
      items: [],
    };
    expect(receiptExtractionOutputSchema.safeParse(noItems).success).toBe(false);
  });

  it("rejects invalid date format", () => {
    const badDate = {
      counterpartyName: "Loja",
      issueDate: "29/09/2026",
      totalCents: 1000,
      items: [
        {
          description: "Item",
          quantity: 1,
          unitPriceCents: 1000,
          totalCents: 1000,
        },
      ],
    };
    expect(receiptExtractionOutputSchema.safeParse(badDate).success).toBe(false);
  });

  it("validates individual receipt item extraction schema", () => {
    const item = {
      description: "Tijolo cerâmico 8 furos",
      quantity: 500,
      unit: "milheiro",
      unitPriceCents: 850,
      totalCents: 425000,
      suggestedScopeItemId: "21000000-0000-4000-8000-000000000001",
    };
    const parsed = receiptItemExtractionSchema.safeParse(item);
    expect(parsed.success).toBe(true);
  });

  it("exports valid JSON schema for structured outputs", () => {
    expect(receiptExtractionJsonSchema.type).toBe("object");
    expect(receiptExtractionJsonSchema.required).toContain("totalCents");
    expect(receiptExtractionJsonSchema.required).toContain("items");
    expect(receiptExtractionJsonSchema.additionalProperties).toBe(false);
  });
});
