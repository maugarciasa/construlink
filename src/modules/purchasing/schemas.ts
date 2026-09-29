import { z } from "zod";
import { isISODate } from "../../lib/dates";
import { calculateLineCents, priceQuoteForCommitment } from "./math";

const uuid = z.uuid();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(isISODate, "Informe uma data válida");
const money = z.string().regex(/^(?:0|[1-9]\d{0,18})$/).refine((value) => BigInt(value) <= BigInt("9223372036854775807"));
const quantity = z.string().regex(/^(?:0|[1-9]\d{0,11})(?:\.\d{1,6})?$/).refine((value) => /[1-9]/.test(value));
const unitPrice = z.string().regex(/^(?:0|[1-9]\d{0,11})(?:\.\d{1,6})?$/).refine((value) => /[1-9]/.test(value));

const quoteItem = z.object({
  scopeItemId: uuid,
  quantity,
  unitPrice,
}).strict().superRefine((item, context) => {
  try {
    calculateLineCents(item.quantity, item.unitPrice);
  } catch {
    context.addIssue({ code: "custom", path: ["unitPrice"], message: "O valor do item precisa totalizar ao menos R$ 0,01." });
  }
});

export const quoteInputSchema = z.object({
  counterpartyId: uuid,
  revisionOfQuoteId: uuid.optional(),
  title: z.string().trim().min(1).max(160),
  quotedOn: date,
  expiresOn: date.nullable(),
  expectedDeliveryOn: date.nullable(),
  paymentTerms: z.string().trim().max(1000),
  freightCents: money,
  discountCents: money,
  items: z.array(quoteItem).min(1).max(100),
}).strict().superRefine((quote, context) => {
  const ids = quote.items.map(({ scopeItemId }) => scopeItemId);
  if (new Set(ids).size !== ids.length) {
    context.addIssue({ code: "custom", path: ["items"], message: "Cada item do escopo pode aparecer uma vez." });
  }
  try {
    priceQuoteForCommitment(quote.items, quote.freightCents, quote.discountCents);
  } catch {
    context.addIssue({ code: "custom", path: ["items"], message: "A cotação excede os limites ou não pode ser representada com precisão pelo financeiro." });
  }
});

export const confirmOrderInputSchema = z.object({
  quoteId: uuid,
  occurredOn: date,
  idempotencyKey: uuid,
}).strict();

export const deliveryInputSchema = z.object({
  occurredOn: date,
  notes: z.string().trim().max(1000),
  items: z.array(z.object({ orderItemId: uuid, quantity }).strict()).min(1).max(100),
}).strict().superRefine((delivery, context) => {
  const ids = delivery.items.map(({ orderItemId }) => orderItemId);
  if (new Set(ids).size !== ids.length) {
    context.addIssue({ code: "custom", path: ["items"], message: "Cada item do pedido pode aparecer uma vez por entrega." });
  }
});

export const purchasingQuoteResultSchema = z.object({
  id: uuid,
  itemCount: z.number().int().min(1).max(100),
  revisionNumber: z.number().int().positive(),
}).strict();
export const purchasingDecisionResultSchema = z.object({ quoteId: uuid, decision: z.literal("rejected") }).strict();
export const purchasingOrderResultSchema = z.object({
  type: z.literal("confirm_commitment"),
  eventId: uuid,
  orderId: uuid,
  operationId: uuid,
  operationItemIds: z.array(uuid).min(1).max(100),
  confirmedTotalCents: money,
  operationVersion: z.number().int().min(1),
}).strict();
export const purchasingDeliveryResultSchema = z.object({
  type: z.literal("recognize"),
  eventId: uuid,
  deliveryId: uuid,
  orderId: uuid,
  recognizedAmountCents: z.string().regex(/^-?(?:0|[1-9]\d{0,18})$/),
  operationVersion: z.number().int().min(1),
}).strict();
export const purchasingCancellationResultSchema = z.object({
  type: z.literal("cancel"), eventId: uuid, orderId: uuid, operationId: uuid,
  cancelledAmountCents: money, operationVersion: z.number().int().positive(),
}).strict();

export function decimalInput(value: string): string {
  const trimmed = value.trim().replaceAll(" ", "");
  const normalized = trimmed.includes(",") ? trimmed.replaceAll(".", "").replace(",", ".") : trimmed;
  if (!/^(?:0|[1-9]\d{0,11})(?:\.\d{1,6})?$/.test(normalized)) throw new TypeError("Invalid decimal input");
  return normalized;
}

export function centsInput(value: string): string {
  const trimmed = value.trim().replaceAll("R$", "").replaceAll(" ", "");
  const normalized = trimmed.includes(",")
    ? trimmed.replaceAll(".", "").replace(",", ".")
    : trimmed;
  const match = normalized.match(/^(0|[1-9]\d*)(?:\.(\d{1,2}))?$/);
  if (!match) throw new TypeError("Invalid BRL value");
  const cents = BigInt(match[1]) * BigInt(100) + BigInt((match[2] ?? "").padEnd(2, "0") || "0");
  if (cents > BigInt("9223372036854775807")) throw new RangeError("BRL amount too large");
  return cents.toString();
}

export { calculateLineCents };
