import { z } from "zod";
import type { WorkExportPayload } from "./schema";
import { sanitizeOriginalFilename } from "../documents/content";

export interface ExportAttachment {
  id: string;
  archivePath: string;
  filename: string;
  mimeType: "application/pdf" | "image/jpeg" | "image/png" | "image/webp";
  sizeBytes: number;
  sha256: string;
}

const documentSchema = z.object({
  id: z.uuid(),
  status: z.string(),
  original_filename: z.string().min(1).max(255),
  mime_type: z.enum(["application/pdf", "image/jpeg", "image/png", "image/webp"]),
  file_size_bytes: z.string().regex(/^(?:[1-9]\d*)$/),
  sha256: z.string().regex(/^(?:\\x)?[0-9a-f]{64}$/i),
}).passthrough();

export function exportableAttachments(payload: WorkExportPayload): ExportAttachment[] {
  const documents = payload.tables.documents;
  if (!documents) return [];

  return documents.rows.flatMap((row) => {
    if (row.status !== "ready") return [];
    const parsed = documentSchema.parse(row);
    const sizeBytes = Number(parsed.file_size_bytes);
    if (!Number.isSafeInteger(sizeBytes) || sizeBytes > 15 * 1024 * 1024) {
      throw new Error("Anexo excede o limite validado de documentos.");
    }
    const filename = sanitizeOriginalFilename(parsed.original_filename);
    return [{
      id: parsed.id,
      archivePath: `attachments/${parsed.id}_${filename}`,
      filename,
      mimeType: parsed.mime_type,
      sizeBytes,
      sha256: parsed.sha256.replace(/^\\x/i, "").toLowerCase(),
    }];
  });
}

/** Storage object keys are internal; the portable data records the included attachment manifest instead. */
export function publicExportPayload(payload: WorkExportPayload): WorkExportPayload {
  const documents = payload.tables.documents;
  if (!documents?.columns.includes("storage_path")) return payload;
  const columns = documents.columns.filter((column) => column !== "storage_path");
  const rows = documents.rows.map((row) => Object.fromEntries(
    Object.entries(row).filter(([key]) => key !== "storage_path"),
  ));
  return {
    ...payload,
    tables: {
      ...payload.tables,
      documents: { ...documents, columns, rows },
    },
  };
}
