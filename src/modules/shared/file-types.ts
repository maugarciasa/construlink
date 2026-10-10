export const FILE_EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};
export const isAllowedFileType = (mime: string) => Object.hasOwn(FILE_EXTENSIONS, mime);

const startsWith = (bytes: Uint8Array, signature: number[], offset = 0) =>
  bytes.byteLength >= offset + signature.length && signature.every((value, index) => bytes[offset + index] === value);

/** Confere os primeiros bytes com o tipo declarado: um .exe renomeado para .pdf não passa. */
export function matchesDeclaredType(bytes: Uint8Array, mime: string): boolean {
  switch (mime) {
    case "image/jpeg": return startsWith(bytes, [0xff, 0xd8, 0xff]);
    case "image/png": return startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    case "image/webp": return startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) && startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8);
    case "application/pdf": return startsWith(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d]);
    default: return false;
  }
}
