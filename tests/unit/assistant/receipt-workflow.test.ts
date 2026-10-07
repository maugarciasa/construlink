import { describe, expect, it } from "vitest";
import { normalizeScanMimeType, scanReceiptImage } from "@/modules/assistant/receipt-workflow";
import { ReceiptScanError } from "@/modules/assistant/receipt-scanner";
import type { AssistantProvider } from "@/modules/assistant/provider-transport";

const input = { imageBase64: "AAAA", mimeType: "image/png" };
const GOOD = '{"counterpartyName":null,"issueDate":null,"totalCents":500,"description":null}';
const noText = async () => { throw new Error("n/a"); };
const ok = (outputText: string): AssistantProvider => ({ generateMultimodal: async () => ({ outputText, model: "m" }), generateStructured: noText });

describe("scanReceiptImage", () => {
  it("returns validated fields", async () => {
    const out = await scanReceiptImage([ok(GOOD)], input);
    expect(out).toEqual({ counterpartyName: null, issueDate: null, totalCents: 500, description: null });
  });
  it("maps provider failure to ReceiptScanError", async () => {
    const failing: AssistantProvider = { generateMultimodal: async () => { throw new Error("boom"); }, generateStructured: noText };
    await expect(scanReceiptImage([failing], input)).rejects.toBeInstanceOf(ReceiptScanError);
  });
  it("maps invalid output to ReceiptScanError", async () => {
    await expect(scanReceiptImage([ok("{}")], input)).rejects.toBeInstanceOf(ReceiptScanError);
  });
});

describe("scanReceiptImage fallback", () => {
  const failing: AssistantProvider = { generateMultimodal: async () => { throw new Error("down"); }, generateStructured: noText };
  it("uses the second provider when the first errors", async () => {
    const out = await scanReceiptImage([failing, ok(GOOD)], input);
    expect(out.totalCents).toBe(500);
  });
  it("uses the second provider when the first returns unreadable output", async () => {
    const out = await scanReceiptImage([ok("lixo"), ok(GOOD)], input);
    expect(out.totalCents).toBe(500);
  });
  it("does not call the second provider when the first works", async () => {
    let calls = 0;
    const second: AssistantProvider = { generateMultimodal: async () => { calls += 1; return { outputText: GOOD, model: "m" }; }, generateStructured: noText };
    await scanReceiptImage([ok(GOOD), second], input);
    expect(calls).toBe(0);
  });
  it("fails with ReceiptScanError when all providers fail, or when none exist", async () => {
    await expect(scanReceiptImage([failing, ok("{}")], input)).rejects.toBeInstanceOf(ReceiptScanError);
    await expect(scanReceiptImage([], input)).rejects.toBeInstanceOf(ReceiptScanError);
  });
});

describe("normalizeScanMimeType", () => {
  it("normalizes known types and falls back to extension", () => {
    expect(normalizeScanMimeType("a.jpg", "image/jpg")).toBe("image/jpeg");
    expect(normalizeScanMimeType("nota.PDF", "")).toBe("application/pdf");
    expect(normalizeScanMimeType("a.exe", "application/x-msdownload")).toBe("application/x-msdownload");
  });
});
