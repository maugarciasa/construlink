import { quantitySchema, decimalUnitPriceSchema } from "../finance/schemas";

export type PricingMode = "unit" | "daily" | "fixed";

const MICROS = BigInt(1_000_000);
const ROUNDING_DENOMINATOR = BigInt(10_000_000_000);

function micros(value: string): bigint {
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole) * MICROS + BigInt((fraction + "000000").slice(0, 6));
}

export function validateMeasurement(input: {
  pricingMode: PricingMode;
  requestedQuantity: string;
  remainingQuantity: string;
}): string {
  const requested = quantitySchema.parse(input.requestedQuantity);
  const remaining = quantitySchema.parse(input.remainingQuantity);
  const requestedMicros = micros(requested);
  if (requestedMicros > micros(remaining)) throw new RangeError("Produção excede o saldo contratado.");
  if (input.pricingMode === "daily" && requestedMicros % MICROS !== BigInt(0)) {
    throw new RangeError("Diárias devem ser informadas em dias inteiros.");
  }
  return requested;
}

/** Matches PostgreSQL round(quantity * unit_price * 100) using exact decimals; may be zero. */
export function measurementCents(quantity: string, unitPrice: string): string {
  const validQuantity = quantitySchema.parse(quantity);
  const validPrice = decimalUnitPriceSchema.parse(unitPrice);
  const product = micros(validQuantity) * micros(validPrice);
  return ((product + ROUNDING_DENOMINATOR / BigInt(2)) / ROUNDING_DENOMINATOR).toString();
}

/** A measurement to record: same rounding, but it must be worth at least one cent. */
export function calculateMeasurement(quantity: string, unitPrice: string): string {
  const cents = measurementCents(quantity, unitPrice);
  if (cents === "0") throw new RangeError("Medição deve corresponder a pelo menos um centavo.");
  return cents;
}
