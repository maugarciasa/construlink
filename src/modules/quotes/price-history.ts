export interface PriceRecord {
  id: string;
  itemDescription: string;
  counterparty: string;
  amountCents: number;
  unitPriceCents?: number | null;
  quantity?: number | null;
  unit?: string | null;
  occurredOn: string;
  source: "expense" | "quote";
  /** Só despesa quitada: proposta e conta em aberto não contam como "último pago". */
  paid?: boolean;
}

export interface ItemPriceSummary {
  query: string;
  matchCount: number;
  lastPaid: PriceRecord | null;
  lowestPrice: PriceRecord | null;
  highestPrice: PriceRecord | null;
  averageCents: number | null;
  history: PriceRecord[];
}

export interface OfferComparison {
  diffCents: number;
  percentDiff: number;
  label: string;
}

export function normalizeItem(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function matchesItem(needle: string, candidate: string): boolean {
  const normNeedle = normalizeItem(needle);
  const normCandidate = normalizeItem(candidate);
  if (!normNeedle || !normCandidate) return false;
  if (normCandidate.includes(normNeedle) || normNeedle.includes(normCandidate)) return true;

  const strippedNeedle = normNeedle.replace(/\s+/g, "");
  const strippedCandidate = normCandidate.replace(/\s+/g, "");
  if (strippedCandidate.includes(strippedNeedle) || strippedNeedle.includes(strippedCandidate)) return true;

  const tokens = normNeedle.split(" ").filter((t) => t.length >= 2);
  if (tokens.length === 0) return false;

  return tokens.every((token) => {
    const strippedToken = token.replace(/\s+/g, "");
    return normCandidate.includes(token) || strippedCandidate.includes(strippedToken);
  });
}

export function summarizePriceHistory(query: string, records: PriceRecord[]): ItemPriceSummary {
  const matching = records.filter((r) => r.amountCents > 0 && matchesItem(query, r.itemDescription));

  if (matching.length === 0) {
    return {
      query,
      matchCount: 0,
      lastPaid: null,
      lowestPrice: null,
      highestPrice: null,
      averageCents: null,
      history: [],
    };
  }

  const sorted = [...matching].sort((a, b) => b.occurredOn.localeCompare(a.occurredOn));
  const lastPaid = sorted.find((r) => r.paid) ?? null;

  let lowest = sorted[0];
  let highest = sorted[0];
  let totalCents = 0;

  for (const r of sorted) {
    if (r.amountCents < lowest.amountCents) lowest = r;
    if (r.amountCents > highest.amountCents) highest = r;
    totalCents += r.amountCents;
  }

  const averageCents = Math.round(totalCents / sorted.length);

  return {
    query,
    matchCount: sorted.length,
    lastPaid,
    lowestPrice: lowest,
    highestPrice: highest,
    averageCents,
    history: sorted,
  };
}

export function compareOfferWithHistory(offerTotalCents: number, summary: ItemPriceSummary): OfferComparison | null {
  if (!summary.lastPaid || summary.lastPaid.amountCents <= 0) return null;
  const lastCents = summary.lastPaid.amountCents;
  const diffCents = offerTotalCents - lastCents;
  const percentDiff = Math.round((diffCents / lastCents) * 100);

  if (diffCents === 0) {
    return { diffCents: 0, percentDiff: 0, label: "Mesmo valor do último pago" };
  }
  if (diffCents < 0) {
    return {
      diffCents,
      percentDiff,
      label: `${Math.abs(percentDiff)}% abaixo do último pago`,
    };
  }
  return {
    diffCents,
    percentDiff,
    label: `${percentDiff}% acima do último pago`,
  };
}
