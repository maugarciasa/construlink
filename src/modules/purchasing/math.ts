const MONEY_MAX = BigInt("9223372036854775807");
const MILLION = BigInt(1_000_000);
const HALF_SCALE = BigInt(5_000_000_000);
const CENT_SCALE = BigInt(10_000_000_000);
const DECIMAL = /^(?:0|[1-9]\d{0,11})(?:\.\d{1,6})?$/;

function toMicros(value: string): bigint {
  if (!DECIMAL.test(value)) throw new RangeError("Invalid numeric(18,6) value");
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole) * MILLION + BigInt((fraction + "000000").slice(0, 6));
}

/** Mirrors PostgreSQL round(quantity * unit_price * 100) for non-negative decimals. */
export function calculateLineCents(quantity: string, unitPrice: string): string {
  const cents = (toMicros(quantity) * toMicros(unitPrice) + HALF_SCALE) / CENT_SCALE;
  if (cents <= BigInt(0) || cents > MONEY_MAX) throw new RangeError("Line amount is outside supported cent precision");
  return cents.toString();
}

/** Deterministic largest-remainder allocation; input order breaks equal remainders. */
export function allocateAdjustmentCents(weights: number[], totalCents: number): number[] {
  if (!Number.isSafeInteger(totalCents) || totalCents < 0
      || weights.length === 0 || weights.some((weight) => !Number.isSafeInteger(weight) || weight < 0)) {
    throw new RangeError("Invalid cents allocation");
  }
  const normalized = weights.map(BigInt);
  const totalWeight = normalized.reduce((sum, value) => sum + value, BigInt(0));
  if (totalWeight <= BigInt(0) || BigInt(totalCents) > totalWeight) {
    throw new RangeError("Adjustment exceeds eligible item value");
  }
  const cents = BigInt(totalCents);
  const rows = normalized.map((weight, index) => {
    const numerator = cents * weight;
    return { index, allocated: numerator / totalWeight, remainder: numerator % totalWeight };
  });
  let remaining = cents - rows.reduce((sum, row) => sum + row.allocated, BigInt(0));
  for (const row of [...rows].sort((left, right) => {
    if (left.remainder === right.remainder) return left.index - right.index;
    return left.remainder > right.remainder ? -1 : 1;
  })) {
    if (remaining === BigInt(0)) break;
    row.allocated += BigInt(1);
    remaining -= BigInt(1);
  }
  return rows.map(({ allocated }) => Number(allocated));
}

export function allocateAdjustmentBigInt(weights: bigint[], cents: bigint, tieBreakerKeys?: string[]): bigint[] {
  if (cents < BigInt(0) || weights.length === 0 || weights.some((weight) => weight < BigInt(0))) {
    throw new RangeError("Invalid cents allocation");
  }
  const denominator = weights.reduce((sum, weight) => sum + weight, BigInt(0));
  if (denominator <= BigInt(0) || cents > denominator) throw new RangeError("Adjustment exceeds eligible item value");
  const rows = weights.map((weight, index) => {
    const numerator = cents * weight;
    return { index, allocated: numerator / denominator, remainder: numerator % denominator };
  });
  let remaining = cents - rows.reduce((sum, row) => sum + row.allocated, BigInt(0));
  for (const row of [...rows].sort((left, right) => {
    if (left.remainder === right.remainder) {
      if (tieBreakerKeys && tieBreakerKeys[left.index] && tieBreakerKeys[right.index]) {
        return tieBreakerKeys[left.index].localeCompare(tieBreakerKeys[right.index]);
      }
      return left.index - right.index;
    }
    return left.remainder > right.remainder ? -1 : 1;
  })) {
    if (remaining === BigInt(0)) break;
    row.allocated += BigInt(1);
    remaining -= BigInt(1);
  }
  return rows.map(({ allocated }) => allocated);
}

export interface QuoteLinePriceInput {
  quantity: string;
  unitPrice: string;
}

export interface QuoteCommitmentPrice extends QuoteLinePriceInput {
  grossCents: string;
  freightCents: string;
  discountCents: string;
  netCents: string;
  effectiveUnitPrice: string;
}

function ceilDiv(numerator: bigint, denominator: bigint): bigint {
  return (numerator + denominator - BigInt(1)) / denominator;
}

function formatMicros(value: bigint): string {
  return `${value / MILLION}.${String(value % MILLION).padStart(6, "0")}`;
}

function unitPriceForLineCents(quantity: string, amountCents: bigint): string {
  const quantityMicros = toMicros(quantity);
  const lowerProduct = amountCents * CENT_SCALE - HALF_SCALE;
  const upperProduct = (amountCents + BigInt(1)) * CENT_SCALE - HALF_SCALE - BigInt(1);
  const minimum = lowerProduct <= BigInt(0) ? BigInt(1) : ceilDiv(lowerProduct, quantityMicros);
  const maximum = upperProduct / quantityMicros;
  if (minimum > maximum || maximum > BigInt("999999999999999999") && minimum > BigInt("999999999999999999")) {
    throw new RangeError("Quote line amount cannot be represented by numeric(18,6) unit price");
  }
  const boundedMaximum = maximum > BigInt("999999999999999999") ? BigInt("999999999999999999") : maximum;
  if (minimum > boundedMaximum) throw new RangeError("Quote line amount cannot be represented by numeric(18,6) unit price");
  const closest = (amountCents * CENT_SCALE + quantityMicros / BigInt(2)) / quantityMicros;
  const selected = closest < minimum ? minimum : closest > boundedMaximum ? boundedMaximum : closest;
  if (calculateLineCents(quantity, formatMicros(selected)) !== amountCents.toString()) {
    throw new RangeError("Quote line amount cannot be represented by numeric(18,6) unit price");
  }
  return formatMicros(selected);
}

/**
 * Allocate commercial adjustments by largest remainder, then encode each net
 * line as a unit price accepted by the existing financial commitment command.
 */
export function priceQuoteForCommitment(
  lines: QuoteLinePriceInput[],
  freightCents: string,
  discountCents: string,
): QuoteCommitmentPrice[] {
  if (lines.length === 0 || lines.length > 100 || !/^\d+$/.test(freightCents) || !/^\d+$/.test(discountCents)) {
    throw new RangeError("Invalid quote amounts");
  }
  const gross = lines.map(({ quantity, unitPrice }) => BigInt(calculateLineCents(quantity, unitPrice)));
  const grossTotal = gross.reduce((sum, amount) => sum + amount, BigInt(0));
  const freight = BigInt(freightCents);
  const discount = BigInt(discountCents);
  const maximum = BigInt("9223372036854775807");
  if (grossTotal + freight > maximum || discount > grossTotal + freight || grossTotal + freight - discount <= BigInt(0)) {
    throw new RangeError("Invalid quote amounts");
  }
  const tieBreakers = lines.map((line) => (line as { scopeItemId?: string }).scopeItemId ?? "");
  const freightShares = freight === BigInt(0) ? gross.map(() => BigInt(0)) : allocateAdjustmentBigInt(gross, freight, tieBreakers);
  const afterFreight = gross.map((amount, index) => amount + freightShares[index]);
  const discountShares = discount === BigInt(0) ? gross.map(() => BigInt(0)) : allocateAdjustmentBigInt(afterFreight, discount, tieBreakers);
  return lines.map((line, index) => {
    const net = afterFreight[index] - discountShares[index];
    if (net <= BigInt(0) || net > maximum) throw new RangeError("Quote line must retain a positive exact cent amount");
    return {
      ...line,
      grossCents: gross[index].toString(),
      freightCents: freightShares[index].toString(),
      discountCents: discountShares[index].toString(),
      netCents: net.toString(),
      effectiveUnitPrice: unitPriceForLineCents(line.quantity, net),
    };
  });
}
