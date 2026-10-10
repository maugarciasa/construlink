import { z } from "zod";
import { isISODate } from "@/lib/dates";
import { todayISO } from "@/lib/format";

const optionalInt = (max: number) =>
  z.union([z.number("Número inválido").int("Use um número inteiro").min(0, "Não pode ser negativo").max(max, `Máximo ${max}`), z.null()]);

export const diaryEntryInputSchema = z.object({
  workId: z.uuid("Obra inválida"),
  entryOn: z.string().refine(isISODate, "Data inválida").refine((d) => d <= todayISO(), "O diário não aceita data futura"),
  weather: z.enum(["sol", "nublado", "chuva", "outro"], "Clima inválido").nullable(),
  workers: optionalInt(500),
  note: z.string().trim().min(1, "Escreva o que aconteceu hoje").max(2000, "Texto longo demais (máximo 2000 letras)"),
  progressPct: optionalInt(100),
});
export type DiaryEntryInput = z.infer<typeof diaryEntryInputSchema>;
