import { z } from "zod";
import { isISODate } from "@/lib/dates";
import { cleanName } from "@/modules/professionals/group";

const isoDate = z.string().refine(isISODate, "Data inválida");

export const phaseInputSchema = z
  .object({
    id: z.uuid("Fase não encontrada").optional(),
    workId: z.uuid("Obra inválida"),
    name: z.string().transform(cleanName).pipe(z.string().min(1, "Informe o nome da fase").max(80, "Nome longo demais (máximo 80 letras)")),
    plannedStart: isoDate,
    plannedEnd: isoDate,
    percentDone: z.number("Percentual inválido").int("Use um número inteiro").min(0, "O percentual vai de 0 a 100").max(100, "O percentual vai de 0 a 100"),
  })
  .refine((v) => v.plannedEnd >= v.plannedStart, { message: "A data final deve ser igual ou depois da inicial", path: ["plannedEnd"] });

export type PhaseInput = z.infer<typeof phaseInputSchema>;
