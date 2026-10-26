import { logActionError } from "@/lib/log";
import type { AssistantProvider } from "./provider-transport";
import { parseReceiptExtraction, ReceiptScanError } from "./receipt-scanner";
import type { ReceiptExtractionOutput } from "./schemas";

/** Registra qual provedor falhou e por quê, sem a mensagem (pode carregar trecho da nota ou da frase). */
function logProviderFailure(action: string, index: number, total: number, error: unknown): void {
  const name = error instanceof Error ? error.name : "Error";
  const code = typeof error === "object" && error !== null && "code" in error ? (error as { code: unknown }).code : undefined;
  logActionError(`${action} provider ${index + 1}/${total}`, { name, code });
}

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

/**
 * Tries each provider in order and returns the first validated extraction.
 * A provider that errors or returns unreadable output hands over to the next one;
 * ReceiptScanError is thrown only when all of them fail.
 */
export async function scanReceiptImage(
  providers: AssistantProvider[],
  input: { imageBase64: string; mimeType: string },
): Promise<ReceiptExtractionOutput> {
  for (const [index, provider] of providers.entries()) {
    try {
      const result = await provider.generateMultimodal(input);
      return parseReceiptExtraction(result.outputText);
    } catch (error) {
      logProviderFailure("scanReceiptImage", index, providers.length, error);
    }
  }
  throw new ReceiptScanError();
}
