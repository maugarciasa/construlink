import { describe, expect, it } from "vitest";
import { normalizeScanMimeType, scanReceiptImage } from "@/modules/assistant/receipt-workflow";
import { ReceiptScanError } from "@/modules/assistant/receipt-scanner";
import type { AssistantProvider } from "@/modules/assistant/provider-transport";

const input = { imageBase64: "AAAA", mimeType: "image/png" };
const ok = (outputText: string): AssistantProvider => ({ generateMultimodal: async () => ({ outputText, model: "m" }) });

describe("scanReceiptImage", () => {
  it("returns validated fields", async () => {
    const out = await scanReceiptImage(ok('{"counterpartyName":null,"issueDate":null,"totalCents":500,"description":null}'), input);
    expect(out).toEqual({ counterpartyName: null, issueDate: null, totalCents: 500, description: null });
  });
  it("maps provider failure to ReceiptScanError", async () => {
    const failing: AssistantProvider = { generateMultimodal: async () => { throw new Error("boom"); } };
    await expect(scanReceiptImage(failing, input)).rejects.toBeInstanceOf(ReceiptScanError);
  });
  it("maps invalid output to ReceiptScanError", async () => {
    await expect(scanReceiptImage(ok("{}"), input)).rejects.toBeInstanceOf(ReceiptScanError);
  });
});

describe("normalizeScanMimeType", () => {
  it("normalizes known types and falls back to extension", () => {
    expect(normalizeScanMimeType("a.jpg", "image/jpg")).toBe("image/jpeg");
    expect(normalizeScanMimeType("nota.PDF", "")).toBe("application/pdf");
    expect(normalizeScanMimeType("a.exe", "application/x-msdownload")).toBe("application/x-msdownload");
  });
});
