import {
  receiptExtractionOutputSchema,
  type ReceiptExtractionOutput,
} from "./schemas";
import type { AssistantProvider } from "./provider-transport";

export interface ScopeItemCandidate {
  id: string;
  name: string;
  unit?: string;
}

export interface ScanReceiptImageInput {
  provider: AssistantProvider;
  imageBase64: string;
  mimeType: string;
  scopeItems?: ScopeItemCandidate[];
}

export class ReceiptScanError extends Error {
  constructor(message = "Falha ao processar o comprovante.") {
    super(message);
    this.name = "ReceiptScanError";
  }
}

const STOP_WORDS = new Set([
  "de",
  "da",
  "do",
  "das",
  "dos",
  "e",
  "em",
  "na",
  "no",
  "nas",
  "nos",
  "para",
  "pra",
  "com",
  "por",
  "sem",
  "a",
  "o",
  "as",
  "os",
  "um",
  "uma",
  "uns",
  "umas",
]);

function normalizeText(str: string): string {
  return str
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokenize(text: string): string[] {
  return normalizeText(text)
    .split(" ")
    .filter((word) => word.length > 0 && !STOP_WORDS.has(word));
}

export function matchScopeItem(
  itemDescription: string,
  scopeItems: ScopeItemCandidate[],
): string | undefined {
  const normItem = normalizeText(itemDescription);
  if (!normItem || scopeItems.length === 0) {
    return undefined;
  }

  const itemTokens = tokenize(itemDescription);
  if (itemTokens.length === 0) {
    return undefined;
  }
  const itemTokenSet = new Set(itemTokens);

  let bestCandidateId: string | undefined = undefined;
  let bestScore = 0;

  for (const candidate of scopeItems) {
    const normCand = normalizeText(candidate.name);
    if (!normCand) continue;

    const candTokens = tokenize(candidate.name);
    if (candTokens.length === 0) continue;

    // Conflito de números / medidas: se o escopo exige uma medida específica (ex: 50mm)
    // que não está presente no item, rejeita para evitar atribuição errônea.
    const candNumericTokens = candTokens.filter((token) => /\d/.test(token));
    const hasConflictingNumber = candNumericTokens.some((token) => !itemTokenSet.has(token));
    if (hasConflictingNumber) {
      continue;
    }

    let score = 0;

    if (normItem === normCand) {
      score = 10_000 + normCand.length;
    } else {
      const paddedItem = ` ${normItem} `;
      const paddedCand = ` ${normCand} `;

      if (paddedItem.includes(paddedCand)) {
        // Frase inteira contida no item como substring delimitada
        score = 5_000 + normCand.length * 10;
      } else {
        const matchedTokens = candTokens.filter((token) => itemTokenSet.has(token));
        const candCoverage = matchedTokens.length / candTokens.length;
        const itemCoverage = matchedTokens.length / itemTokens.length;

        if (candCoverage >= 0.7) {
          score = 2_000 * candCoverage + matchedTokens.length * 100;
        } else if (itemCoverage >= 0.7 && matchedTokens.length >= 2) {
          score = 1_000 * itemCoverage + matchedTokens.length * 50;
        }
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestCandidateId = candidate.id;
    }
  }

  const MIN_MATCH_SCORE = 500;
  return bestScore >= MIN_MATCH_SCORE ? bestCandidateId : undefined;
}

export async function scanReceiptImage(
  input: ScanReceiptImageInput,
): Promise<ReceiptExtractionOutput> {
  const result = await input.provider.generateMultimodal({
    imageBase64: input.imageBase64,
    mimeType: input.mimeType,
  });

  const cleanedText = result.outputText
    .trim()
    .replace(/^```(?:json)?\n?/, "")
    .replace(/\n?```$/, "")
    .trim();

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(cleanedText);
  } catch {
    throw new ReceiptScanError(
      "A resposta do assistente não contém um JSON válido com os dados do comprovante.",
    );
  }

  const parseResult = receiptExtractionOutputSchema.safeParse(parsedJson);
  if (!parseResult.success) {
    throw new ReceiptScanError(
      "Os dados extraídos da imagem não estão no formato esperado.",
    );
  }

  const receipt = parseResult.data;

  if (!input.scopeItems || input.scopeItems.length === 0) {
    return receipt;
  }

  const enrichedItems = receipt.items.map((item) => {
    if (item.suggestedScopeItemId) {
      return item;
    }
    const matchedId = matchScopeItem(item.description, input.scopeItems!);
    return {
      ...item,
      suggestedScopeItemId: matchedId ?? undefined,
    };
  });

  return {
    ...receipt,
    items: enrichedItems,
  };
}
