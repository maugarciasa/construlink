import { randomUUID } from "node:crypto";
import { z } from "zod";
import { fail, GENERIC_ERROR, type Db, type ServiceResult } from "@/modules/shared/result";
import { MAX_RECEIPT_BYTES } from "@/modules/shared/receipt-limits";
import { makeThumbnail, thumbnailPath } from "@/modules/expenses/receipt-thumbnail";
import { logActionError } from "@/lib/log";
import { FILE_EXTENSIONS, isAllowedFileType, matchesDeclaredType } from "@/modules/shared/file-types";

export const WORK_FILES_BUCKET = "work-files";
/** Mesma validade dos links das notas. */
const SIGNED_URL_SECONDS = 300;
/** Chame antes de assinar: assim o link nunca vence antes do que a página acredita. */
export const signedUrlsExpireAt = () => Date.now() + SIGNED_URL_SECONDS * 1000;
export type DocType = "alvara" | "art" | "projeto" | "contrato" | "outro";
export interface WorkFileMeta { kind: "diary" | "document"; refId?: string; docType?: DocType; title: string; expiresOn?: string }

const ids = z.object({ ownerId: z.uuid(), workId: z.uuid(), refId: z.uuid().optional() });

/**
 * Sobe para `<dono da obra>/<obra>/<uuid>.<ext>` e registra a linha. Use SEMPRE o cliente da sessão do usuário:
 * o Storage grava owner_id a partir do JWT e a leitura do lançador depende disso.
 * Com um `id` estável, reenviar um arquivo que já entrou devolve a linha existente.
 * Se a linha falhar, tenta remover o objeto; o lançador não tem permissão de apagar, então ali pode sobrar um órfão (best-effort).
 */
export async function attachWorkFile(
  db: Db, ownerId: string, workId: string, meta: WorkFileMeta, file: { bytes: Uint8Array; mimeType: string }, id: string = randomUUID(),
): Promise<ServiceResult<{ id: string }>> {
  if (!ids.safeParse({ ownerId, workId, refId: meta.refId }).success) return fail("Dados inválidos");
  if (!isAllowedFileType(file.mimeType)) return fail("Formato não suportado. Envie PDF, JPEG, PNG ou WebP.");
  if (file.bytes.byteLength < 1 || file.bytes.byteLength > MAX_RECEIPT_BYTES) return fail("O arquivo deve ter entre 1 byte e 15 MiB.");
  if (!matchesDeclaredType(file.bytes, file.mimeType)) return fail("O conteúdo do arquivo não confere com o formato. Envie PDF, JPEG, PNG ou WebP de verdade.");
  const title = meta.title.trim();
  if (!title || title.length > 150) return fail("Informe um título de até 150 letras.");
  const existing = await db.from("work_files").select("id").eq("id", id).eq("work_id", workId).maybeSingle();
  if (existing.error) return fail(GENERIC_ERROR);
  if (existing.data) return { ok: true, data: { id: existing.data.id } };
  const path = `${ownerId}/${workId}/${randomUUID()}.${FILE_EXTENSIONS[file.mimeType]}`;
  const up = await db.storage.from(WORK_FILES_BUCKET).upload(path, file.bytes, { contentType: file.mimeType, upsert: false });
  if (up.error) return fail(GENERIC_ERROR);
  const row = await db.from("work_files").insert({
    id, owner_id: ownerId, work_id: workId, kind: meta.kind, ref_id: meta.refId ?? null, doc_type: meta.docType ?? null,
    title, storage_path: path, mime_type: file.mimeType, size_bytes: file.bytes.byteLength, expires_on: meta.expiresOn ?? null,
  }).select("id").single();
  if (row.error) {
    const removed = await db.storage.from(WORK_FILES_BUCKET).remove([path]);
    if (removed.error) logActionError("attachWorkFile cleanup", removed.error);
    return fail(GENERIC_ERROR);
  }
  // Miniatura só para a lista do diário; sem ela a tela mostra a foto original, então a falha não derruba o envio.
  const thumbnail = meta.kind === "diary" ? await makeThumbnail(file.bytes, file.mimeType) : null;
  if (thumbnail) {
    const thumb = await db.storage.from(WORK_FILES_BUCKET).upload(thumbnailPath(path), thumbnail, { contentType: "image/webp", upsert: false });
    if (thumb.error) logActionError("attachWorkFile thumbnail", thumb.error);
  }
  return { ok: true, data: { id: row.data.id } };
}

/** Original e miniatura: toda remoção leva os dois. */
export const workFileObjects = (path: string) => [path, thumbnailPath(path)];

/** URL assinada só para caminhos que a RLS deixou o usuário ler (a lista vem de uma consulta já filtrada). */
export async function signedWorkFileUrls(db: Db, paths: string[]): Promise<Record<string, string>> {
  if (!paths.length) return {};
  const res = await db.storage.from(WORK_FILES_BUCKET).createSignedUrls(paths, SIGNED_URL_SECONDS);
  if (res.error) logActionError("signedWorkFileUrls", res.error);
  const out: Record<string, string> = {};
  for (const item of res.data ?? []) if (item.path && item.signedUrl) out[item.path] = item.signedUrl;
  return out;
}

/** Só o dono apaga (RLS); sem permissão a linha não some e volta erro. */
export async function deleteWorkFile(db: Db, fileId: string): Promise<ServiceResult> {
  const row = await db.from("work_files").delete().eq("id", fileId).select("storage_path");
  if (row.error || row.data.length === 0) return fail(GENERIC_ERROR);
  const removed = await db.storage.from(WORK_FILES_BUCKET).remove(workFileObjects(row.data[0].storage_path));
  if (removed.error) logActionError("deleteWorkFile storage", removed.error);
  return { ok: true, data: undefined };
}
