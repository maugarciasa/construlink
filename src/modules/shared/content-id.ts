import { createHash } from "node:crypto";

/** UUIDv8 (definido pela aplicação) ligado ao conteúdo: o mesmo arquivo no mesmo escopo dá sempre o mesmo id. */
export function contentId(scope: unknown[], bytes: Uint8Array): string {
  const hash = createHash("sha256").update(JSON.stringify(scope)).update(bytes).digest("hex");
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-8${hash.slice(13, 16)}-${((parseInt(hash[16], 16) & 3) | 8).toString(16)}${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}
