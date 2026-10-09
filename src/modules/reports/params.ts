import { z } from "zod";
import { MONTH_PATTERN } from "@/lib/dates";

const month = z.string().regex(MONTH_PATTERN, "Mês inválido.");

const querySchema = z
  .object({
    format: z.enum(["xlsx", "pdf"], "Formato inválido."),
    de: month.optional(),
    ate: month.optional(),
    categoria: z.uuid("Categoria inválida.").optional(),
    situacao: z.enum(["pagas", "a-pagar"], "Situação inválida.").optional(),
  })
  .refine((q) => !q.de || !q.ate || q.de <= q.ate, { message: "O mês inicial deve vir antes do final.", path: ["de"] });

export type ReportQuery = z.infer<typeof querySchema>;

/** Valida a query string do export; parâmetros vazios (formulário em branco) contam como ausentes. */
export function parseReportQuery(params: URLSearchParams): { ok: true; data: ReportQuery } | { ok: false; error: string } {
  const raw: Record<string, string> = {};
  for (const key of ["format", "de", "ate", "categoria", "situacao"]) {
    const value = params.get(key);
    if (value) raw[key] = value;
  }
  const parsed = querySchema.safeParse(raw);
  if (parsed.success) return { ok: true, data: parsed.data };
  return { ok: false, error: parsed.error.issues[0]?.message ?? "Parâmetros inválidos." };
}
