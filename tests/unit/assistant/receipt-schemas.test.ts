import { describe, expect, it } from "vitest";
import { receiptExtractionJsonSchema, receiptExtractionOutputSchema } from "@/modules/assistant/schemas";

describe("receipt extraction schemas", () => {
  it("json schema requires every property (strict mode) and matches the zod keys", () => {
    const zodKeys = Object.keys(receiptExtractionOutputSchema.shape).sort();
    expect([...receiptExtractionJsonSchema.required].sort()).toEqual(zodKeys);
    expect(Object.keys(receiptExtractionJsonSchema.properties).sort()).toEqual(zodKeys);
  });
  it("rejects amounts above the expense limit", () => {
    const base = { counterpartyName: null, issueDate: null, description: null };
    expect(receiptExtractionOutputSchema.safeParse({ ...base, totalCents: 100_000_000_001 }).success).toBe(false);
    expect(receiptExtractionOutputSchema.safeParse({ ...base, totalCents: 100_000_000_000 }).success).toBe(true);
  });
});
