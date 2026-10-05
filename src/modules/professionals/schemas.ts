import { z } from "zod";
import { decimalUnitPriceSchema, isoDateSchema, quantitySchema } from "../finance/schemas";

const uuid = z.uuid();

export const professionalContractLineSchema = z.object({
  lineKey: uuid.optional(),
  scopeItemId: uuid,
  pricingMode: z.enum(["unit", "daily", "fixed"]),
  quantity: quantitySchema,
  unitPrice: decimalUnitPriceSchema,
  notes: z.string().trim().max(1000).optional(),
  producedQuantity: quantitySchema.optional(),
}).strict().superRefine((line, context) => {
  if (line.pricingMode === "daily" && !/^(?:0|[1-9]\d*)$/.test(line.quantity)) {
    context.addIssue({ code: "custom", path: ["quantity"], message: "Diárias devem usar dias inteiros." });
  }
  if (line.pricingMode === "fixed" && line.quantity !== "1") {
    context.addIssue({ code: "custom", path: ["quantity"], message: "Contrato fixo usa uma unidade de contrato." });
  }
});

export const professionalContractLinesSchema = z.array(professionalContractLineSchema).min(1).max(100)
  .superRefine((lines, context) => {
    if (new Set(lines.map((line) => line.scopeItemId)).size !== lines.length) {
      context.addIssue({ code: "custom", message: "Cada item de orçamento deve aparecer uma vez." });
    }
  });

export const professionalMeasurementLinesSchema = z.array(z.object({
  contractLineId: uuid,
  quantity: quantitySchema,
}).strict()).min(1).max(100).superRefine((lines, context) => {
  if (new Set(lines.map((line) => line.contractLineId)).size !== lines.length) {
    context.addIssue({ code: "custom", message: "Cada linha do contrato deve aparecer uma vez." });
  }
});

export const saveProfessionalContractSchema = z.object({
  workId: uuid,
  counterpartyId: uuid.optional(),
  professionalName: z.string().trim().min(1).max(160),
  specialty: z.string().trim().min(1).max(120),
  phone: z.string().trim().max(32).optional(),
  email: z.union([z.literal(""), z.email().max(254)]).optional(),
  profileNotes: z.string().trim().max(2000).optional(),
  contractId: uuid.optional(),
  expectedVersion: z.number().int().positive().optional(),
  validFrom: isoDateSchema,
  validUntil: isoDateSchema.optional(),
  paymentTerms: z.string().trim().min(1).max(500),
  reason: z.string().trim().min(1).max(500),
  lines: professionalContractLinesSchema,
}).strict().superRefine((input, context) => {
  if (input.contractId && !input.expectedVersion) {
    context.addIssue({ code: "custom", path: ["expectedVersion"], message: "Informe a versão atual para criar um aditivo." });
  }
  if (input.validUntil && input.validUntil < input.validFrom) {
    context.addIssue({ code: "custom", path: ["validUntil"], message: "A validade final deve ocorrer após a inicial." });
  }
});

export const professionalMeasurementSchema = z.object({
  workId: uuid,
  contractId: uuid,
  measurementId: uuid.optional(),
  expectedRevision: z.number().int().positive().optional(),
  measuredOn: isoDateSchema,
  lines: professionalMeasurementLinesSchema,
}).strict();

export const professionalApprovalSchema = z.object({
  workId: uuid, measurementId: uuid, expectedRevision: z.number().int().positive(),
  dueOn: isoDateSchema, idempotencyKey: uuid,
}).strict();

export const professionalCancellationSchema = z.object({
  workId: uuid, measurementId: uuid, expectedRevision: z.number().int().positive(),
  cancelledOn: isoDateSchema, reason: z.string().trim().min(1).max(1000), idempotencyKey: uuid,
}).strict();

export const professionalAdvanceSchema = z.object({
  workId: uuid, contractId: uuid, accountId: uuid,
  amountCents: z.string().regex(/^[1-9]\d{0,18}$/), occurredOn: isoDateSchema,
  reason: z.string().trim().min(1).max(500), idempotencyKey: uuid,
}).strict();

export const professionalCreditApplicationSchema = z.object({
  workId: uuid, contractId: uuid, creditEffectId: uuid, installmentId: uuid,
  amountCents: z.string().regex(/^[1-9]\d{0,18}$/), occurredOn: isoDateSchema, idempotencyKey: uuid,
}).strict();
