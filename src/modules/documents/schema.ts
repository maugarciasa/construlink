import { z } from "zod";
import { isISODate } from "@/lib/dates";
import type { DocType } from "./work-files";

export const DOC_TYPE_LABEL: Record<DocType, string> = {
  alvara: "Alvará",
  art: "ART",
  projeto: "Projeto",
  contrato: "Contrato",
  outro: "Outro",
};

export const documentInputSchema = z.object({
  workId: z.uuid("Obra inválida"),
  docType: z.enum(["alvara", "art", "projeto", "contrato", "outro"], "Escolha o tipo do documento"),
  title: z.string().trim().min(1, "Informe o título").max(150, "Título longo demais (máximo 150 letras)"),
  expiresOn: z.string().refine(isISODate, "Data de validade inválida").nullable(),
});
export type DocumentInput = z.infer<typeof documentInputSchema>;
