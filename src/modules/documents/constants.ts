export const MAX_DOCUMENT_BYTES = 15 * 1024 * 1024;
export const DOCUMENT_URL_TTL_SECONDS = 60;

export const DOCUMENT_MIME_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export type DocumentMimeType = (typeof DOCUMENT_MIME_TYPES)[number];

export function normalizeDocumentMimeType(filename: string, mimeType?: string): string {
  const normalized = (mimeType || "").toLowerCase().trim();
  if (normalized === "image/jpeg" || normalized === "image/jpg" || normalized === "image/pjpeg") {
    return "image/jpeg";
  }
  if (normalized === "image/png") return "image/png";
  if (normalized === "image/webp") return "image/webp";
  if (normalized === "application/pdf") return "application/pdf";
  const ext = filename.split(".").pop()?.toLowerCase();
  if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
  if (ext === "png") return "image/png";
  if (ext === "webp") return "image/webp";
  if (ext === "pdf") return "application/pdf";
  return normalized;
}
