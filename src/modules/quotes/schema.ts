import { z } from "zod";
import { isISODate } from "@/lib/dates";
import { INVALID_AMOUNT_MESSAGE, MAX_AMOUNT_CENTS } from "@/modules/shared/money-limits";

export const quoteInputSchema = z.object({
  workId: z.uuid("Obra inválida"),
  item: z.string().trim().min(1, "Informe o item").max(150, "Item longo demais (máximo 150 letras)"),
  // numeric(12,3) no banco: até 999.999.999,999 (no máximo três casas decimais; não arredonda)
  quantity: z.number("Quantidade inválida").positive("Informe uma quantidade maior que zero").max(999_999_999, "Quantidade alta demais")
    .refine((n) => Number(n.toFixed(3)) === n, "Use no máximo três casas decimais"),
  unit: z.string().trim().min(1, "Informe a unidade").max(20, "Unidade longa demais (máximo 20 letras)"),
});

export const offerInputSchema = z.object({
  workId: z.uuid("Obra inválida"),
  quoteId: z.uuid("Cotação não encontrada."),
  supplier: z.string().trim().min(1, "Informe o fornecedor").max(150, "Nome longo demais (máximo 150 letras)"),
  totalCents: z.number(INVALID_AMOUNT_MESSAGE).int(INVALID_AMOUNT_MESSAGE).positive("Informe um valor maior que zero").max(MAX_AMOUNT_CENTS, "Valor alto demais"),
  deliveryDays: z.number("Prazo inválido").int("Use um número inteiro de dias").min(0, "O prazo vai de 0 a 365 dias").max(365, "O prazo vai de 0 a 365 dias").nullable(),
  note: z
    .string()
    .trim()
    .max(300, "Observação longa demais (máximo 300 letras)")
    .optional()
    .transform((value) => value || null),
});

export const launchInputSchema = z.object({
  workId: z.uuid("Obra inválida"),
  quoteId: z.uuid("Cotação não encontrada."),
  categoryId: z.uuid("Escolha a categoria"),
  dueOn: z.string().refine(isISODate, "Informe o vencimento"),
});

export type QuoteInput = z.infer<typeof quoteInputSchema>;
export type OfferInput = z.infer<typeof offerInputSchema>;
export type LaunchInput = z.infer<typeof launchInputSchema>;
