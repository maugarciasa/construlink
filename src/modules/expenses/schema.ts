import { z } from "zod";

export const MAX_AMOUNT_CENTS = 100_000_000_000;

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((value) => (value ? value : undefined));

export const expenseInputSchema = z.object({
  id: z.uuid().optional(),
  workId: z.uuid(),
  categoryId: z.uuid(),
  occurredOn: z.iso.date("Data inválida"),
  amountCents: z
    .number("Valor inválido")
    .int("Valor inválido")
    .positive("Informe um valor maior que zero")
    .max(MAX_AMOUNT_CENTS, "Valor alto demais"),
  description: z.string().trim().min(1, "Informe a descrição").max(200),
  counterparty: optionalText(150),
  notes: optionalText(500),
});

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
