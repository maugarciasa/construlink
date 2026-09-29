export const MAX_DOCUMENT_BYTES = 15 * 1024 * 1024;
export const DOCUMENT_URL_TTL_SECONDS = 60;

export const DOCUMENT_MIME_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export type DocumentMimeType = (typeof DOCUMENT_MIME_TYPES)[number];
