import { describe, expect, it } from "vitest";
import { parseReceiptExtraction, ReceiptScanError } from "@/modules/assistant/receipt-scanner";

const valid = { counterpartyName: " Depósito Central ", issueDate: "2026-10-07", totalCents: 12345, description: "Cimento e areia" };

describe("parseReceiptExtraction", () => {
  it("parses plain and fenced JSON", () => {
    expect(parseReceiptExtraction(JSON.stringify(valid))).toEqual({ ...valid, counterpartyName: "Depósito Central" });
    expect(parseReceiptExtraction("```json\n" + JSON.stringify(valid) + "\n```").totalCents).toBe(12345);
  });
  it("nulls an impossible date instead of failing", () => {
    expect(parseReceiptExtraction(JSON.stringify({ ...valid, issueDate: "2026-02-30" })).issueDate).toBeNull();
  });
  it("truncates long text and nulls blank text", () => {
    const out = parseReceiptExtraction(JSON.stringify({ ...valid, description: "x".repeat(500), counterpartyName: "  " }));
    expect(out.description).toHaveLength(200);
    expect(out.counterpartyName).toBeNull();
  });
  it.each([
    "not json",
    JSON.stringify({ ...valid, totalCents: 0 }),
    JSON.stringify({ ...valid, totalCents: 10.5 }),
    JSON.stringify({ ...valid, totalCents: -5 }),
    JSON.stringify({ counterpartyName: null }),
    "",
  ])("throws ReceiptScanError for %s", (text) => {
    expect(() => parseReceiptExtraction(text)).toThrow(ReceiptScanError);
  });
});
