import { createHash } from "node:crypto";
import { DOCUMENT_MIME_TYPES, MAX_DOCUMENT_BYTES, type DocumentMimeType } from "./constants";

export { DOCUMENT_MIME_TYPES, MAX_DOCUMENT_BYTES, type DocumentMimeType } from "./constants";

export interface VerifiedDocumentBytes {
  mimeType: DocumentMimeType;
  sizeBytes: number;
  sha256Hex: string;
}

export class DocumentValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DocumentValidationError";
  }
}

function startsWith(bytes: Uint8Array, signature: readonly number[], offset = 0): boolean {
  return signature.every((value, index) => bytes[offset + index] === value);
}

export function detectDocumentMimeType(bytes: Uint8Array): DocumentMimeType | null {
  if (startsWith(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d])) return "application/pdf";
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (
    startsWith(bytes, [0x52, 0x49, 0x46, 0x46])
    && startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)
  ) return "image/webp";
  return null;
}

function hasCompleteContainer(bytes: Uint8Array, mimeType: DocumentMimeType): boolean {
  if (mimeType === "application/pdf") {
    const tail = new TextDecoder().decode(bytes.subarray(Math.max(0, bytes.byteLength - 2048)));
    return /%%EOF\s*$/.test(tail);
  }
  if (mimeType === "image/jpeg") {
    if (bytes.byteLength < 12 || !startsWith(bytes, [0xff, 0xd9], bytes.byteLength - 2)) return false;
    let offset = 2;
    let hasFrame = false;
    let hasScan = false;
    while (offset < bytes.byteLength - 2) {
      if (bytes[offset] !== 0xff) return false;
      while (bytes[offset] === 0xff) offset += 1;
      const marker = bytes[offset];
      offset += 1;
      if (marker === 0xd9) return hasFrame && hasScan;
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
      if (offset + 2 > bytes.byteLength - 2) return false;
      const segmentLength = (bytes[offset] << 8) | bytes[offset + 1];
      if (segmentLength < 2 || offset + segmentLength > bytes.byteLength) return false;
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) hasFrame = true;
      if (marker === 0xda) {
        hasScan = true;
        break;
      }
      offset += segmentLength;
    }
    return hasFrame && hasScan;
  }
  if (mimeType === "image/png") {
    if (bytes.byteLength < 45) return false;
    let offset = 8;
    let hasHeader = false;
    let hasData = false;
    while (offset + 12 <= bytes.byteLength) {
      const length = new DataView(bytes.buffer, bytes.byteOffset + offset, 4).getUint32(0, false);
      const chunkEnd = offset + 12 + length;
      if (chunkEnd > bytes.byteLength) return false;
      const chunk = String.fromCharCode(...bytes.subarray(offset + 4, offset + 8));
      if (!hasHeader && (chunk !== "IHDR" || length !== 13)) return false;
      if (chunk === "IHDR") hasHeader = true;
      if (chunk === "IDAT") hasData = true;
      if (chunk === "IEND") {
        return length === 0 && hasHeader && hasData && chunkEnd === bytes.byteLength;
      }
      offset = chunkEnd;
    }
    return false;
  }

  if (bytes.byteLength < 20) return false;
  const declaredSize = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(4, true);
  if (declaredSize + 8 !== bytes.byteLength) return false;
  let offset = 12;
  let hasChunk = false;
  while (offset + 8 <= bytes.byteLength) {
    const chunkLength = new DataView(bytes.buffer, bytes.byteOffset + offset + 4, 4).getUint32(0, true);
    const chunkEnd = offset + 8 + chunkLength + (chunkLength % 2);
    if (chunkEnd > bytes.byteLength) return false;
    hasChunk = true;
    offset = chunkEnd;
  }
  return hasChunk && offset === bytes.byteLength;
}

export function verifyDocumentBytes(
  bytes: Uint8Array,
  expectedMimeType: string,
  expectedSizeBytes: number,
): VerifiedDocumentBytes {
  if (!Number.isSafeInteger(expectedSizeBytes) || expectedSizeBytes < 1 || expectedSizeBytes > MAX_DOCUMENT_BYTES) {
    throw new DocumentValidationError("O arquivo deve ter entre 1 byte e 15 MiB.");
  }
  if (bytes.byteLength !== expectedSizeBytes) {
    throw new DocumentValidationError("O tamanho do arquivo mudou. Reserve o comprovante novamente.");
  }
  if (bytes.byteLength > MAX_DOCUMENT_BYTES) {
    throw new DocumentValidationError("O arquivo excede o limite de 15 MiB.");
  }

  const detectedMimeType = detectDocumentMimeType(bytes);
  if (!detectedMimeType || !DOCUMENT_MIME_TYPES.includes(expectedMimeType as DocumentMimeType)) {
    throw new DocumentValidationError("Use um PDF, JPEG, PNG ou WebP válido.");
  }
  if (detectedMimeType !== expectedMimeType) {
    throw new DocumentValidationError("O conteúdo do arquivo não corresponde ao tipo informado.");
  }
  if (!hasCompleteContainer(bytes, detectedMimeType)) {
    throw new DocumentValidationError("O arquivo parece incompleto ou danificado.");
  }

  return {
    mimeType: detectedMimeType,
    sizeBytes: bytes.byteLength,
    sha256Hex: createHash("sha256").update(bytes).digest("hex"),
  };
}

export function sanitizeOriginalFilename(value: string): string {
  const safe = value
    .normalize("NFC")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/[\\/]/g, "_")
    .trim()
    .slice(0, 255);
  return safe || "comprovante";
}

