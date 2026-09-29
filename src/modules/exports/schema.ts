import { z } from "zod";

const rowSchema = z.record(z.string(), z.unknown());
const tableSchema = z.object({
  columns: z.array(z.string().min(1)).max(300),
  numericColumns: z.array(z.string().min(1)).max(300),
  rows: z.array(rowSchema).max(100_000),
}).strict().superRefine((table, context) => {
  const numeric = new Set(table.numericColumns);
  if (table.numericColumns.some((column) => !table.columns.includes(column))) {
    context.addIssue({ code: "custom", message: "Coluna numérica ausente no esquema da exportação." });
  }
  table.rows.forEach((row, rowIndex) => {
    for (const column of numeric) {
      const value = row[column];
      if (value !== null && value !== undefined
        && (typeof value !== "string" || !/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(value))) {
        context.addIssue({
          code: "custom",
          path: ["rows", rowIndex, column],
          message: "Valores numéricos devem permanecer em texto decimal exato.",
        });
      }
    }
  });
});

export const workExportPayloadSchema = z.object({
  schemaVersion: z.literal(1),
  workId: z.uuid(),
  exportedAt: z.string().min(1).max(80),
  tables: z.record(z.string().regex(/^[a-z][a-z0-9_]*$/), tableSchema),
}).strict();

export type WorkExportPayload = z.infer<typeof workExportPayloadSchema>;
