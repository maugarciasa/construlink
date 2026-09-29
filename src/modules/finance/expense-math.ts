import { decimalUnitPriceSchema, quantitySchema } from "./schemas";

const MAX_BIGINT = BigInt("9223372036854775807");
const MICROS = BigInt(1_000_000);
const PRODUCT_TO_CENTS = BigInt(10_000_000_000);

/** Accept an ungrouped pt-BR decimal and normalize it to numeric(18,6) text. */
export function parseExpenseDecimal(input: string, kind: "quantity" | "price"): string {
  if (input.length > 128) throw new RangeError("O valor excede o limite de caracteres.");
  const normalized = input.trim().replace(",", ".");
  const schema = kind === "quantity" ? quantitySchema : decimalUnitPriceSchema;
  return schema.parse(normalized);
}

function micros(input: string): bigint {
  const [whole, fraction = ""] = input.split(".");
  return BigInt(whole) * MICROS + BigInt((fraction + "000000").slice(0, 6));
}

/** Match PostgreSQL round(quantity * unit_price * 100) without floating point. */
export function calculateLineCents(quantity: string, unitPrice: string): bigint {
  const validQuantity = quantitySchema.parse(quantity);
  const validUnitPrice = decimalUnitPriceSchema.parse(unitPrice);
  const productMicrosSquared = micros(validQuantity) * micros(validUnitPrice);
  const cents = (productMicrosSquared + PRODUCT_TO_CENTS / BigInt(2)) / PRODUCT_TO_CENTS;
  if (cents > MAX_BIGINT) throw new RangeError("O total da despesa excede o limite suportado.");
  return cents;
}
