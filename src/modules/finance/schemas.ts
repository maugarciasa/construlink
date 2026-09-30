import { z } from "zod";
import { isISODate } from "../../lib/dates";
import { financialCommandTypes, type AdjustCommand, type PayCommand } from "./types";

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

const uuidSchema = z.uuid();
const expectedVersionSchema = z.number().int().min(1).max(2147483647);
const commitmentItemSchema = z.object({
  scopeItemId: uuidSchema,
  quantity: quantitySchema,
  unitPrice: decimalUnitPriceSchema,
}).strict();
const recognitionItemSchema = z.object({
  operationItemId: uuidSchema,
  quantity: quantitySchema,
}).strict();
const allocationSchema = z.object({
  installmentId: uuidSchema,
  amount: positiveMoneySchema,
}).strict();
const uniqueAllocationsSchema = z.array(allocationSchema).min(1).max(1200).superRefine((allocations, context) => {
  const ids = allocations.map(({ installmentId }) => installmentId);
  if (new Set(ids).size !== ids.length) {
    context.addIssue({ code: "custom", message: "Cada parcela deve aparecer uma vez" });
  }
});
const adjustmentAllocationSchema = z.object({ installmentId: uuidSchema, amountCents: positiveMoneySchema }).strict();
const uniqueAdjustmentAllocationsSchema = z.array(adjustmentAllocationSchema).max(1200).superRefine((allocations, context) => {
  if (new Set(allocations.map(({ installmentId }) => installmentId)).size !== allocations.length) {
    context.addIssue({ code: "custom", message: "Cada parcela deve aparecer uma vez" });
  }
});
const creditAllocationSchema = z.object({ paymentId: uuidSchema, amountCents: positiveMoneySchema }).strict();
const uniqueCreditAllocationsSchema = z.array(creditAllocationSchema).max(1200).superRefine((allocations, context) => {
  if (new Set(allocations.map(({ paymentId }) => paymentId)).size !== allocations.length) {
    context.addIssue({ code: "custom", message: "Cada pagamento deve aparecer uma vez" });
  }
});
const adjustmentItemBaseSchema = z.object({
  operationItemId: uuidSchema,
  quantity: quantitySchema,
  amountCents: positiveMoneySchema,
  obligationAdjustments: uniqueAdjustmentAllocationsSchema,
}).strict();
const cancelItemSchema = adjustmentItemBaseSchema.superRefine((item, context) => {
  if (!allocationsMatchTotal(item.obligationAdjustments.map(({ amountCents }) => ({ amount: amountCents })), item.amountCents)) {
    context.addIssue({ code: "custom", path: ["obligationAdjustments"], message: "Ajustes de parcelas devem somar o valor do item" });
  }
});
const returnItemSchema = adjustmentItemBaseSchema.extend({ creditAllocations: uniqueCreditAllocationsSchema }).strict().superRefine((item, context) => {
  const allocated = item.obligationAdjustments.reduce((sum, value) => sum + BigInt(value.amountCents), BigInt(0))
    + item.creditAllocations.reduce((sum, value) => sum + BigInt(value.amountCents), BigInt(0));
  if (allocated !== BigInt(item.amountCents)) {
    context.addIssue({ code: "custom", path: ["creditAllocations"], message: "Ajustes de parcelas e créditos devem somar o valor devolvido" });
  }
});
const discountItemSchema = z.object({
  operationItemId: uuidSchema,
  amountCents: positiveMoneySchema,
  obligationAdjustments: uniqueAdjustmentAllocationsSchema,
  creditAllocations: uniqueCreditAllocationsSchema,
}).strict().superRefine((item, context) => {
  const allocated = item.obligationAdjustments.reduce((sum, value) => sum + BigInt(value.amountCents), BigInt(0))
    + item.creditAllocations.reduce((sum, value) => sum + BigInt(value.amountCents), BigInt(0));
  if (allocated !== BigInt(item.amountCents)) {
    context.addIssue({ code: "custom", path: ["creditAllocations"], message: "Ajustes de parcelas e créditos devem somar o desconto" });
  }
});
const uniqueAdjustmentItemsSchema = z.array(cancelItemSchema).min(1).max(100).superRefine((items, context) => {
  if (new Set(items.map(({ operationItemId }) => operationItemId)).size !== items.length) {
    context.addIssue({ code: "custom", message: "Cada item da operação deve aparecer uma vez" });
  }
});
const uniqueReturnItemsSchema = z.array(returnItemSchema).min(1).max(100).superRefine((items, context) => {
  if (new Set(items.map(({ operationItemId }) => operationItemId)).size !== items.length) {
    context.addIssue({ code: "custom", message: "Cada item da operação deve aparecer uma vez" });
  }
});
const uniqueDiscountItemsSchema = z.array(discountItemSchema).min(1).max(100).superRefine((items, context) => {
  if (new Set(items.map(({ operationItemId }) => operationItemId)).size !== items.length) {
    context.addIssue({ code: "custom", message: "Cada item da operação deve aparecer uma vez" });
  }
});
const reversalAllocationSchema = z.object({ installmentId: uuidSchema, amountCents: positiveMoneySchema }).strict();
const uniqueReversalAllocationsSchema = z.array(reversalAllocationSchema).max(1200).superRefine((allocations, context) => {
  if (new Set(allocations.map(({ installmentId }) => installmentId)).size !== allocations.length) {
    context.addIssue({ code: "custom", message: "Cada parcela deve aparecer uma vez" });
  }
});

const nonNegativeQuantitySchema = z.string().regex(
  /^(?:0|[1-9]\d{0,11})(?:\.\d{1,6})?$/,
  "Quantidade deve usar numeric(18,6)",
);

function decimalMicros(value: string): bigint {
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole) * BigInt(1_000_000) + BigInt((fraction + "000000").slice(0, 6));
}

function centsSumMatches(items: Array<{ amount: string }>, expected: string): boolean {
  return items.reduce((sum, item) => sum + BigInt(item.amount), BigInt(0)) === BigInt(expected);
}

const installmentNumberAllocationSchema = z.object({
  installmentNumber: z.number().int().min(1).max(1200),
  amount: positiveMoneySchema,
}).strict();
const uniqueNumberedAllocationsSchema = z.array(installmentNumberAllocationSchema).min(1).max(1200).superRefine((items, context) => {
  if (new Set(items.map(({ installmentNumber }) => installmentNumber)).size !== items.length) {
    context.addIssue({ code: "custom", message: "Cada parcela deve aparecer uma vez" });
  }
});

const expensePaymentSchema = z.discriminatedUnion("sourceKind", [
  z.object({
    sourceKind: z.literal("cash"), accountId: uuidSchema, amount: positiveMoneySchema,
    allocations: uniqueNumberedAllocationsSchema,
  }).strict(),
  z.object({
    sourceKind: z.literal("bank_direct"), loanId: uuidSchema, amount: positiveMoneySchema,
    allocations: uniqueNumberedAllocationsSchema,
  }).strict(),
]);

const loanDestinationSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("account"), accountId: uuidSchema }).strict(),
  z.object({
    kind: z.literal("supplier_payment"), counterpartyId: uuidSchema, allocations: uniqueAllocationsSchema,
  }).strict(),
]);

const loanIdentitySchema = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("create"), counterpartyId: uuidSchema, name: z.string().trim().min(1).max(120),
    contractedPrincipalCents: positiveMoneySchema,
  }).strict(),
  z.object({ mode: z.literal("existing"), loanId: uuidSchema }).strict(),
]);

function allocationsMatchTotal(allocations: Array<{ amount: string }>, total: string): boolean {
  return allocations.reduce((sum, item) => sum + BigInt(item.amount), BigInt(0)) === BigInt(total);
}

export const financialAccountSchema = z.object({
  name: z.string().trim().min(1).max(120),
  accountType: z.enum(["checking", "savings", "cash", "other"]),
  institution: z.string().trim().max(120).optional(),
  identifierSuffix: z.string().trim().max(8).optional(),
}).strict();

export const financialCommandSchema = z.discriminatedUnion("type", [
  z.object({
    version: z.literal(1),
    type: z.literal("confirm_commitment"),
    occurredOn: isoDateSchema,
    counterpartyId: uuidSchema,
    items: z.array(commitmentItemSchema).min(1).max(100),
  }).strict().superRefine((command, context) => {
    const ids = command.items.map((item) => item.scopeItemId);
    if (new Set(ids).size !== ids.length) {
      context.addIssue({ code: "custom", path: ["items"], message: "Cada item de escopo deve aparecer uma vez" });
    }
  }),
  z.object({
    version: z.literal(1),
    type: z.literal("create_obligation"),
    occurredOn: isoDateSchema,
    operationId: uuidSchema,
    expectedVersion: expectedVersionSchema,
    counterpartyId: uuidSchema,
    installments: z.array(z.object({
      dueOn: isoDateSchema,
      amount: positiveMoneySchema,
    }).strict()).min(1).max(1200),
  }).strict(),
  z.object({
    version: z.literal(1),
    type: z.literal("recognize"),
    occurredOn: isoDateSchema,
    operationId: uuidSchema,
    expectedVersion: expectedVersionSchema,
    items: z.array(recognitionItemSchema).min(1).max(100),
  }).strict().superRefine((command, context) => {
    const ids = command.items.map((item) => item.operationItemId);
    if (new Set(ids).size !== ids.length) {
      context.addIssue({ code: "custom", path: ["items"], message: "Cada item da operação deve aparecer uma vez" });
    }
  }),
  z.object({
    version: z.literal(1),
    type: z.literal("pay"),
    occurredOn: isoDateSchema,
    sourceKind: z.enum(["cash", "bank_direct"]),
    accountId: uuidSchema.optional(),
    loanId: uuidSchema.optional(),
    counterpartyId: uuidSchema,
    amount: positiveMoneySchema,
    allocations: uniqueAllocationsSchema,
  }).strict().superRefine((command, context) => {
    if ((command.sourceKind === "cash" && (!command.accountId || command.loanId))
       || (command.sourceKind === "bank_direct" && (command.accountId || !command.loanId))) {
      context.addIssue({ code: "custom", path: ["accountId"], message: "Pagamento em caixa exige conta; pagamento direto exige empréstimo" });
    }
    if (!allocationsMatchTotal(command.allocations, command.amount)) {
      context.addIssue({ code: "custom", path: ["allocations"], message: "Alocações devem somar o pagamento" });
    }
  }).transform((command) => command as PayCommand),
  z.object({
    version: z.literal(1),
    type: z.literal("advance"),
    occurredOn: isoDateSchema,
    accountId: uuidSchema,
    counterpartyId: uuidSchema,
    amount: positiveMoneySchema,
    reason: z.string().trim().min(1).max(500),
  }).strict(),
  z.object({
    version: z.literal(1),
    type: z.literal("apply_credit"),
    occurredOn: isoDateSchema,
    creditEffectId: uuidSchema,
    allocations: uniqueAllocationsSchema,
  }).strict(),
  z.object({
    version: z.literal(1),
    type: z.literal("transfer"),
    occurredOn: isoDateSchema,
    fromAccountId: uuidSchema,
    toAccountId: uuidSchema,
    amount: positiveMoneySchema,
  }).strict().superRefine((command, context) => {
    if (command.fromAccountId === command.toAccountId) {
      context.addIssue({ code: "custom", path: ["toAccountId"], message: "As contas devem ser diferentes" });
    }
  }),
  z.object({
    version: z.literal(1),
    type: z.literal("fund"),
    occurredOn: isoDateSchema,
    accountId: uuidSchema,
    amount: positiveMoneySchema,
    sourceName: z.string().trim().min(1).max(120),
    sourceType: z.enum(["own", "gift", "other"]),
  }).strict(),
  z.object({
    version: z.literal(1),
    type: z.literal("record_expense"),
    occurredOn: isoDateSchema,
    counterpartyId: uuidSchema,
    description: z.string().trim().min(1).max(300),
    totalAmountCents: positiveMoneySchema,
    items: z.array(z.object({
      scopeItemId: uuidSchema,
      quantity: quantitySchema,
      unitPrice: decimalUnitPriceSchema,
      recognizedQuantity: nonNegativeQuantitySchema,
    }).strict()).min(1).max(100),
    installments: z.array(z.object({ dueOn: isoDateSchema, amount: positiveMoneySchema }).strict()).min(1).max(1200),
    payment: expensePaymentSchema.optional(),
  }).strict().superRefine((command, context) => {
    const ids = command.items.map((item) => item.scopeItemId);
    if (new Set(ids).size !== ids.length) context.addIssue({ code: "custom", path: ["items"], message: "Cada item de escopo deve aparecer uma vez" });
    for (const [index, item] of command.items.entries()) {
      if (decimalMicros(item.recognizedQuantity) > decimalMicros(item.quantity)) {
        context.addIssue({ code: "custom", path: ["items", index, "recognizedQuantity"], message: "Quantidade reconhecida excede a comprada" });
      }
    }
    if (!centsSumMatches(command.installments, command.totalAmountCents)) {
      context.addIssue({ code: "custom", path: ["installments"], message: "Parcelas devem somar o total da despesa" });
    }
    if (command.payment) {
      if (!centsSumMatches(command.payment.allocations, command.payment.amount)) {
        context.addIssue({ code: "custom", path: ["payment", "allocations"], message: "Alocações devem somar o pagamento" });
      }
      const amountsByNumber = new Map(command.installments.map((item, index) => [index + 1, BigInt(item.amount)]));
      for (const allocation of command.payment.allocations) {
        if (allocation.amount && BigInt(allocation.amount) > (amountsByNumber.get(allocation.installmentNumber) ?? BigInt(0))) {
          context.addIssue({ code: "custom", path: ["payment", "allocations"], message: "Pagamento excede o valor da parcela" });
        }
      }
    }
  }),
  z.object({
    version: z.literal(1),
    type: z.literal("draw_loan"),
    occurredOn: isoDateSchema,
    amount: positiveMoneySchema,
    loan: loanIdentitySchema,
    destination: loanDestinationSchema,
  }).strict().superRefine((command, context) => {
    if (command.loan.mode === "create" && BigInt(command.amount) > BigInt(command.loan.contractedPrincipalCents)) {
      context.addIssue({ code: "custom", path: ["amount"], message: "Liberação excede o principal contratado" });
    }
    if (command.destination.kind === "supplier_payment" && !allocationsMatchTotal(command.destination.allocations, command.amount)) {
      context.addIssue({ code: "custom", path: ["destination", "allocations"], message: "Alocações devem somar o valor liberado" });
    }
  }),
  z.object({
    version: z.literal(1),
    type: z.literal("repay_loan"),
    occurredOn: isoDateSchema,
    loanId: uuidSchema,
    accountId: uuidSchema,
    principalCents: nonNegativeMoneySchema,
    feeCents: nonNegativeMoneySchema,
    feeScopeItemId: uuidSchema.optional(),
  }).strict().superRefine((command, context) => {
    if (BigInt(command.principalCents) + BigInt(command.feeCents) <= BigInt(0)) {
      context.addIssue({ code: "custom", path: ["principalCents"], message: "Informe principal ou encargos a pagar" });
    }
    if (BigInt(command.principalCents) + BigInt(command.feeCents) > MAX_BIGINT) {
      context.addIssue({ code: "custom", path: ["feeCents"], message: "Total excede os centavos suportados" });
    }
    if ((BigInt(command.feeCents) > BigInt(0)) !== Boolean(command.feeScopeItemId)) {
      context.addIssue({ code: "custom", path: ["feeScopeItemId"], message: "Item de financiamento é obrigatório quando houver encargos" });
    }
  }),
  z.object({
    version: z.literal(1), type: z.literal("cancel"), occurredOn: isoDateSchema,
    operationId: uuidSchema, expectedVersion: expectedVersionSchema,
    reason: z.string().trim().min(1).max(1000), items: uniqueAdjustmentItemsSchema,
  }).strict(),
  z.object({
    version: z.literal(1), type: z.literal("return"), occurredOn: isoDateSchema,
    operationId: uuidSchema, expectedVersion: expectedVersionSchema,
    reason: z.string().trim().min(1).max(1000), creditStatus: z.enum(["claimed", "accepted"]),
    items: uniqueReturnItemsSchema,
  }).strict(),
  z.object({
    version: z.literal(1), type: z.literal("adjust"), mode: z.enum(["accept_credit", "reject_credit", "discount"]),
    occurredOn: isoDateSchema, reason: z.string().trim().min(1).max(1000),
    claimId: uuidSchema.optional(), amountCents: positiveMoneySchema.optional(),
    operationId: uuidSchema.optional(), expectedVersion: expectedVersionSchema.optional(),
    items: uniqueDiscountItemsSchema.optional(),
  }).strict().superRefine((command, context) => {
    if (command.mode === "discount") {
      if (!command.operationId || !command.expectedVersion || !command.items || command.claimId || command.amountCents) {
        context.addIssue({ code: "custom", message: "Desconto exige operação, versão e rateio por item; campos de crédito não se aplicam" });
      }
    } else if (!command.claimId || !command.amountCents || command.operationId || command.expectedVersion || command.items) {
      context.addIssue({ code: "custom", message: "Decisão de crédito exige claim e valor positivo, sem campos de desconto" });
    }
  }).transform((command) => command as AdjustCommand),
  z.object({
    version: z.literal(1), type: z.literal("refund"), occurredOn: isoDateSchema,
    creditEffectId: uuidSchema, accountId: uuidSchema, amountCents: positiveMoneySchema,
    reason: z.string().trim().min(1).max(1000),
  }).strict(),
  z.object({
    version: z.literal(1), type: z.literal("reverse"), occurredOn: isoDateSchema,
    sourceEventId: uuidSchema, paymentId: uuidSchema.optional(), creditEffectId: uuidSchema.optional(), amountCents: positiveMoneySchema,
    allocations: uniqueReversalAllocationsSchema, reason: z.string().trim().min(1).max(1000),
  }).strict().superRefine((command, context) => {
    if (command.allocations.length > 0
        && !allocationsMatchTotal(command.allocations.map(({ amountCents }) => ({ amount: amountCents })), command.amountCents)) {
      context.addIssue({ code: "custom", path: ["allocations"], message: "Alocações devem somar o estorno" });
    }
  }),
]);

export const financialCommandResultSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("confirm_commitment"),
    eventId: uuidSchema,
    operationId: uuidSchema,
    operationItemIds: z.array(uuidSchema).min(1),
    confirmedTotalCents: nonNegativeMoneySchema,
    operationVersion: z.number().int().positive(),
  }).strict(),
  z.object({
    type: z.literal("create_obligation"),
    eventId: uuidSchema,
    operationId: uuidSchema,
    obligationId: uuidSchema,
    totalAmountCents: positiveMoneySchema,
    operationVersion: z.number().int().positive(),
  }).strict(),
  z.object({
    type: z.literal("recognize"),
    eventId: uuidSchema,
    operationId: uuidSchema,
    recognizedAmountCents: positiveMoneySchema,
    operationVersion: z.number().int().positive(),
  }).strict(),
  z.object({
    type: z.literal("pay"),
    eventId: uuidSchema,
    paymentId: uuidSchema,
    allocatedAmountCents: positiveMoneySchema,
    cashAmountCents: nonNegativeMoneySchema,
  }).strict(),
  z.object({
    type: z.literal("advance"),
    eventId: uuidSchema,
    paymentId: uuidSchema,
    creditEffectId: uuidSchema,
    amountCents: positiveMoneySchema,
    creditGrantedCents: positiveMoneySchema,
  }).strict(),
  z.object({
    type: z.literal("apply_credit"),
    eventId: uuidSchema,
    creditEffectId: uuidSchema,
    allocatedAmountCents: positiveMoneySchema,
    remainingCreditCents: nonNegativeMoneySchema,
  }).strict(),
  z.object({
    type: z.literal("transfer"),
    eventId: uuidSchema,
    transferKey: uuidSchema,
    amountCents: positiveMoneySchema,
  }).strict(),
  z.object({
    type: z.literal("fund"),
    eventId: uuidSchema,
    fundingSourceId: uuidSchema,
    cashEntryId: uuidSchema,
    amountCents: positiveMoneySchema,
  }).strict(),
  z.object({
    type: z.literal("record_expense"), eventId: uuidSchema, operationId: uuidSchema,
    obligationId: uuidSchema, paymentId: uuidSchema.nullable(), totalAmountCents: positiveMoneySchema,
    recognizedAmountCents: nonNegativeMoneySchema, paidAmountCents: nonNegativeMoneySchema,
  }).strict(),
  z.object({
    type: z.literal("draw_loan"), eventId: uuidSchema, loanId: uuidSchema,
    loanEffectId: uuidSchema, paymentId: uuidSchema.nullable(), amountCents: positiveMoneySchema,
    cashAmountCents: nonNegativeMoneySchema,
  }).strict(),
  z.object({
    type: z.literal("repay_loan"), eventId: uuidSchema, loanId: uuidSchema, paymentId: uuidSchema,
    principalCents: nonNegativeMoneySchema, feeCents: nonNegativeMoneySchema, cashAmountCents: positiveMoneySchema,
  }).strict(),
  z.object({
    type: z.literal("cancel"), eventId: uuidSchema, operationId: uuidSchema,
    adjustedAmountCents: positiveMoneySchema, operationVersion: z.number().int().positive(),
  }).strict(),
  z.object({
    type: z.literal("return"), eventId: uuidSchema, operationId: uuidSchema,
    returnedAmountCents: positiveMoneySchema, creditClaimIds: z.array(uuidSchema),
    acceptedCreditCents: nonNegativeMoneySchema, operationVersion: z.number().int().positive(),
  }).strict(),
  z.object({
    type: z.literal("adjust"), eventId: uuidSchema,
    mode: z.enum(["accept_credit", "reject_credit", "discount"]),
    claimId: uuidSchema.optional(), operationId: uuidSchema.optional(),
    decision: z.enum(["accept", "reject"]).optional(), decidedAmountCents: positiveMoneySchema,
    operationVersion: z.number().int().positive().optional(), creditClaimIds: z.array(uuidSchema).optional(),
  }).strict(),
  z.object({
    type: z.literal("refund"), eventId: uuidSchema, paymentId: uuidSchema,
    creditEffectId: uuidSchema, amountCents: positiveMoneySchema,
  }).strict(),
  z.object({
    type: z.literal("reverse"), eventId: uuidSchema, sourceEventId: uuidSchema,
    paymentId: uuidSchema.nullable().optional(), creditEffectId: uuidSchema.optional(),
    reversedAmountCents: positiveMoneySchema,
  }).strict(),
]);
