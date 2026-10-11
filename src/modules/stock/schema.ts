import { z } from "zod";
import { isISODate } from "@/lib/dates";
import { todayISO } from "@/lib/format";

// numeric(12,3) no banco: até três casas decimais
const threeDecimals = (n: number) => Math.abs(n * 1000 - Math.round(n * 1000)) < 1e-6;

export const itemInputSchema = z.object({
  workId: z.uuid("Obra inválida"),
  name: z.string().trim().min(1, "Informe o item").max(100, "Nome longo demais (máximo 100 letras)"),
  unit: z.string().trim().min(1, "Informe a unidade").max(20, "Unidade longa demais (máximo 20 letras)"),
  minQty: z
    .number("Quantidade mínima inválida")
    .min(0, "A quantidade mínima não pode ser negativa")
    .max(1_000_000, "Quantidade mínima alta demais")
    .refine(threeDecimals, "Use no máximo três casas decimais"),
});

export const moveInputSchema = z.object({
  workId: z.uuid("Obra inválida"),
  itemId: z.uuid("Item não encontrado."),
  kind: z.enum(["in", "out"], "Escolha entrada ou saída"),
  qty: z
    .number("Quantidade inválida")
    .positive("Informe uma quantidade maior que zero")
    .max(1_000_000, "Quantidade alta demais")
    .refine(threeDecimals, "Use no máximo três casas decimais"),
  movedOn: z.string().refine(isISODate, "Data inválida").refine((d) => d <= todayISO(), "O estoque não aceita data futura"),
  note: z
    .string()
    .trim()
    .max(200, "Observação longa demais (máximo 200 letras)")
    .optional()
    .transform((value) => value || null),
  expenseId: z.uuid("Despesa inválida").nullable().optional(),
});

export type ItemInput = z.infer<typeof itemInputSchema>;
export type MoveInput = z.infer<typeof moveInputSchema>;
