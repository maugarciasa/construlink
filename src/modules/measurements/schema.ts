import { z } from "zod";
import { isISODate } from "@/lib/dates";
import { todayISO } from "@/lib/format";

export const measurementInputSchema = z.object({
  workId: z.uuid("Obra inválida"),
  agreementId: z.uuid("Profissional inválido"),
  measuredOn: z.string().refine(isISODate, "Data inválida").refine((d) => d <= todayISO(), "A medição não aceita data futura"),
  percentCumulative: z.number("Percentual inválido").int("Use um número inteiro").min(1, "O percentual vai de 1 a 100").max(100, "O percentual vai de 1 a 100"),
  note: z
    .string()
    .trim()
    .max(500, "Observação longa demais (máximo 500 letras)")
    .optional()
    .transform((value) => value || null),
});

export const releaseInputSchema = z.object({
  workId: z.uuid("Obra inválida"),
  measurementId: z.uuid("Medição não encontrada"),
  categoryId: z.uuid("Escolha uma categoria de mão de obra."),
  dueOn: z.string().refine(isISODate, "Informe o vencimento"),
});

export type MeasurementInput = z.infer<typeof measurementInputSchema>;
export type ReleaseInput = z.infer<typeof releaseInputSchema>;
