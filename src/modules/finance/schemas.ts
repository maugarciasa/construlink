import { z } from "zod";
import { isISODate } from "../../lib/dates";
import { financialCommandTypes } from "./types";

const MAX_BIGINT = BigInt("9223372036854775807");
const MIN_BIGINT = -MAX_BIGINT - BigInt(1);
const MAX_CENTS_TEXT_LENGTH = 20;
const canonicalMoney = /^(?:0|[1-9]\d*|-[1-9]\d*)$/;

function isMoneyInRange(value: string): boolean {
  if (value.length > MAX_CENTS_TEXT_LENGTH) return false;
  if (!canonicalMoney.test(value)) return false;
  const amount = BigInt(value);
  return amount >= MIN_BIGINT && amount <= MAX_BIGINT;
}

/** Signed integer cents transported as a canonical decimal string. */
export const moneySchema = z.string().superRefine((value, context) => {
  if (value.length > MAX_CENTS_TEXT_LENGTH) {
    context.addIssue({ code: "custom", message: "Valor em centavos excede o limite de caracteres" });
    return;
  }
  if (!canonicalMoney.test(value)) {
    context.addIssue({ code: "custom", message: "Valor em centavos deve ser texto inteiro canônico" });
    return;
  }
  if (!isMoneyInRange(value)) {
    context.addIssue({ code: "custom", message: "Valor em centavos excede o limite suportado" });
  }
});

export const nonNegativeMoneySchema = moneySchema.refine(
  (value) => isMoneyInRange(value) && BigInt(value) >= BigInt(0),
  "O valor não pode ser negativo",
);

export const positiveMoneySchema = moneySchema.refine(
  (value) => isMoneyInRange(value) && BigInt(value) > BigInt(0),
  "O valor deve ser positivo",
);

/** Decimal reais per unit, numeric(18,6), kept as text to avoid binary rounding. */
export const decimalUnitPriceSchema = z.string().regex(
  /^(?:0|[1-9]\d{0,11})(?:\.\d{1,6})?$/,
  "Preço unitário deve ser decimal positivo com até seis casas",
).refine((value) => /[1-9]/.test(value), "O preço unitário deve ser positivo");

export const quantitySchema = z.string().regex(
  /^(?:0|[1-9]\d{0,11})(?:\.\d{1,6})?$/,
  "Quantidade deve usar numeric(18,6)",
).refine((value) => /[1-9]/.test(value), "A quantidade deve ser positiva");

export const isoDateSchema = z.string().regex(
  /^(\d{4})-(\d{2})-(\d{2})$/,
  "Data deve usar o formato YYYY-MM-DD",
).refine(isISODate, "Data civil inexistente");

export const financialCommandTypeSchema = z.enum(financialCommandTypes);
export const financialCommandEnvelopeSchema = z.object({
  type: financialCommandTypeSchema,
  version: z.literal(1),
}).strict();
