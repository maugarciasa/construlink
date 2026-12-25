import { z } from "zod";
import { INVALID_AMOUNT_MESSAGE, MAX_AMOUNT_CENTS } from "@/modules/shared/money-limits";

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((value) => (value ? value : undefined));

/** Limite do texto da busca, igual ao de `list_expenses_filtered` no banco. */
export const MAX_EXPENSE_SEARCH = 100;

const threeDecimals = (n: number) => Math.abs(n * 1000 - Math.round(n * 1000)) < 1e-6;

export { PAYMENT_METHODS } from "./payment-methods";
export const PAYMENT_METHOD_KEYS = ["pix", "dinheiro", "transferencia", "boleto", "cartao", "cheque", "outro"] as const;

export const expenseItemInputSchema = z.object({
  productId: z.uuid().optional(),
  productName: z.string().trim().min(1, "Informe o produto").max(120, "Nome do produto longo demais"),
  quantity: z
    .number("Quantidade inválida")
    .positive("Quantidade deve ser maior que zero")
    .max(999_999_999, "Quantidade alta demais")
    .refine(threeDecimals, "Use no máximo três casas decimais"),
  unit: z.string().trim().min(1, "Informe a unidade").max(20, "Unidade longa demais"),
  unitPriceCents: z
    .number(INVALID_AMOUNT_MESSAGE)
    .int(INVALID_AMOUNT_MESSAGE)
    .min(0, "Valor unitário inválido")
    .max(MAX_AMOUNT_CENTS, "Valor alto demais"),
  totalCents: z
    .number(INVALID_AMOUNT_MESSAGE)
    .int(INVALID_AMOUNT_MESSAGE)
    .positive("Informe o total do item")
    .max(MAX_AMOUNT_CENTS, "Valor alto demais"),
});

export const expenseInputSchema = z
  .object({
  id: z.uuid().optional(),
  creationKey: z.uuid().optional(),
  workId: z.uuid(),
  categoryId: z.uuid("Escolha a categoria"),
  occurredOn: z.iso.date("Data inválida"),
  amountCents: z
    .number(INVALID_AMOUNT_MESSAGE)
    .int(INVALID_AMOUNT_MESSAGE)
    .positive("Informe um valor maior que zero")
    .max(MAX_AMOUNT_CENTS, "Valor alto demais"),
  description: z.string().trim().min(1, "Informe a descrição").max(200),
  counterparty: optionalText(150),
  notes: optionalText(500),
  paid: z.boolean().default(true),
  partial: z.boolean().default(false),
  dueOn: z.iso.date("Vencimento inválido").optional(),
  installments: z
    .number("Parcelas inválidas")
    .int("Parcelas inválidas")
    .min(1, "Parcelas inválidas")
    .max(24, "No máximo 24 parcelas")
    .default(1),
  items: z.array(expenseItemInputSchema).max(50, "No máximo 50 itens por despesa").optional(),
})
  .refine((value) => value.paid || value.partial || value.dueOn, { message: "Informe o vencimento", path: ["dueOn"] })
  .refine((value) => !(value.partial && value.installments > 1), { message: "Pagamento aos poucos não usa parcelas", path: ["installments"] });

export const renameWorkProductSchema = z.object({
  workId: z.uuid(),
  productId: z.uuid(),
  name: z.string().trim().min(1, "Informe o nome do produto").max(120, "Nome longo demais"),
  defaultUnit: z.string().trim().min(1, "Informe a unidade").max(20, "Unidade longa demais"),
  defaultCategoryId: z.uuid().nullable().optional(),
});

export const mergeWorkProductsSchema = z
  .object({
    workId: z.uuid(),
    sourceId: z.uuid("Escolha o produto de origem"),
    targetId: z.uuid("Escolha o produto de destino"),
  })
  .refine((value) => value.sourceId !== value.targetId, { message: "Escolha produtos diferentes para unificar", path: ["targetId"] });

export const deleteWorkProductSchema = z.object({
  workId: z.uuid(),
  productId: z.uuid(),
});

export const paymentInputSchema = z.object({
  workId: z.uuid(),
  expenseId: z.uuid(),
  requestKey: z.uuid(),
  amountCents: z
    .number(INVALID_AMOUNT_MESSAGE)
    .int(INVALID_AMOUNT_MESSAGE)
    .positive("Informe um valor maior que zero")
    .max(MAX_AMOUNT_CENTS, "Valor alto demais"),
  paidOn: z.iso.date("Data inválida"),
  method: z.enum(PAYMENT_METHOD_KEYS).optional(),
  description: optionalText(200),
  notes: optionalText(500),
  correctsId: z.uuid().optional(),
});

export const reversePaymentSchema = z.object({ workId: z.uuid(), paymentId: z.uuid() });

export const categoryInputSchema = z.object({
  id: z.uuid().optional(),
  workId: z.uuid(),
  name: z.string().trim().min(1, "Informe o nome").max(80),
  kind: z.enum(["material", "labor", "other"]),
});

export const budgetItemInputSchema = z.object({
  workId: z.uuid(),
  categoryId: z.uuid(),
  plannedCents: z.number().int().min(0).max(MAX_AMOUNT_CENTS),
});

export type ExpenseItemSchemaInput = z.infer<typeof expenseItemInputSchema>;
export type ExpenseInput = z.infer<typeof expenseInputSchema>;
export type CategoryInput = z.infer<typeof categoryInputSchema>;
export type BudgetItemInput = z.infer<typeof budgetItemInputSchema>;
