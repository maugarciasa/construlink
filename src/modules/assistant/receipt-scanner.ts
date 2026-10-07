import { receiptExtractionOutputSchema, type ReceiptExtractionOutput } from "./schemas";

export class ReceiptScanError extends Error {
  constructor(message = "Não consegui ler a nota, preencha à mão") {
    super(message);
    this.name = "ReceiptScanError";
  }
}

export function parseReceiptExtraction(outputText: string): ReceiptExtractionOutput {
  const cleaned = outputText
    .trim()
    .replace(/^```(?:json)?\n?/, "")
    .replace(/\n?```$/, "")
    .trim();

  let json: unknown;
  try {
    json = JSON.parse(cleaned);
  } catch {
    throw new ReceiptScanError();
  }

  const parsed = receiptExtractionOutputSchema.safeParse(json);
  if (!parsed.success) throw new ReceiptScanError();
  return parsed.data;
}
