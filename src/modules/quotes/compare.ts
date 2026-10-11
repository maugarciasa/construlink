export interface OfferForRank { id: string; totalCents: number; deliveryDays: number | null }

const NO_DELIVERY = Number.MAX_SAFE_INTEGER;

/** Menor total primeiro; no empate, menor prazo. Prazo ausente conta como o pior. Ordenação estável. */
export function rankOffers(offers: OfferForRank[]): { id: string; rank: number; diffCents: number }[] {
  const sorted = [...offers].sort((a, b) =>
    a.totalCents - b.totalCents || (a.deliveryDays ?? NO_DELIVERY) - (b.deliveryDays ?? NO_DELIVERY));
  const best = sorted[0]?.totalCents ?? 0;
  return sorted.map((o, i) => ({ id: o.id, rank: i + 1, diffCents: o.totalCents - best }));
}
