import { z } from "zod";

export const reportFiltersSchema = z.object({
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  counterpartyId: z.uuid().optional(),
  categoryId: z.uuid().optional(),
  stageId: z.uuid().optional(),
  environmentId: z.uuid().optional(),
}).strict().superRefine((filters, context) => {
  if (filters.from && filters.to && filters.from > filters.to) {
    context.addIssue({ code: "custom", path: ["to"], message: "A data final deve ser igual ou posterior à inicial." });
  }
});

const filterKeys = ["from", "to", "counterpartyId", "categoryId", "stageId", "environmentId"] as const;

export function parseReportFilters(params: URLSearchParams) {
  const raw: Record<string, string> = {};
  for (const key of filterKeys) {
    const values = params.getAll(key);
    if (values.length > 1) return reportFiltersSchema.safeParse({ [key]: "repeated" });
    if (values[0]) raw[key] = values[0];
  }
  return reportFiltersSchema.safeParse(raw);
}
