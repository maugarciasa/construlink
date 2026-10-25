import { z } from "zod";
import { INVALID_AMOUNT_MESSAGE, MAX_AMOUNT_CENTS } from "@/modules/shared/money-limits";

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((value) => (value ? value : undefined));

export const PAYMENT_METHODS = {
  pix: "Pix",
  dinheiro: "Dinheiro",
  transferencia: "Transferência",
  boleto: "Boleto",
  cartao: "Cartão",
  cheque: "Cheque",
  outro: "Outro",
} as const;
export const PAYMENT_METHOD_KEYS = ["pix", "dinheiro", "transferencia", "boleto", "cartao", "cheque", "outro"] as const;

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
})
  .refine((value) => value.paid || value.partial || value.dueOn, { message: "Informe o vencimento", path: ["dueOn"] })
  .refine((value) => !(value.partial && value.installments > 1), { message: "Pagamento aos poucos não usa parcelas", path: ["installments"] });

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

export type ExpenseInput = z.infer<typeof expenseInputSchema>;
export type CategoryInput = z.infer<typeof categoryInputSchema>;
export type BudgetItemInput = z.infer<typeof budgetItemInputSchema>;
