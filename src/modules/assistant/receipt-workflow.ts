import type { AssistantProvider } from "./provider-transport";
import { parseReceiptExtraction, ReceiptScanError } from "./receipt-scanner";
import type { ReceiptExtractionOutput } from "./schemas";

export const MAX_SCAN_RECEIPT_BYTES = 15 * 1024 * 1024;
export const SCAN_MIME_TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"] as const;

export function normalizeScanMimeType(filename: string, mimeType?: string): string {
  const normalized = (mimeType || "").toLowerCase().trim();
  if (normalized === "image/jpg" || normalized === "image/pjpeg") return "image/jpeg";
  if ((SCAN_MIME_TYPES as readonly string[]).includes(normalized)) return normalized;
  const ext = filename.split(".").pop()?.toLowerCase();
  if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
  if (ext === "png") return "image/png";
  if (ext === "webp") return "image/webp";
  if (ext === "pdf") return "application/pdf";
  return normalized;
}

/** Sends the receipt to the provider and returns validated fields. Throws ReceiptScanError on any failure. */
export async function scanReceiptImage(
  provider: AssistantProvider,
  input: { imageBase64: string; mimeType: string },
): Promise<ReceiptExtractionOutput> {
  let result;
  try {
    result = await provider.generateMultimodal(input);
  } catch {
    throw new ReceiptScanError();
  }
  return parseReceiptExtraction(result.outputText);
}
