import { createHash, randomUUID } from "node:crypto";
import { logActionError } from "@/lib/log";
import { fail, GENERIC_ERROR, type Db, type ServiceResult } from "@/modules/shared/result";
import { MAX_RECEIPT_BYTES, MAX_RECEIPT_FILES } from "@/modules/shared/receipt-limits";
import { matchesDeclaredType } from "@/modules/shared/file-types";
import { makeThumbnail, thumbnailPath } from "./receipt-thumbnail";
import { deleteExpense } from "./service";

const EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};

export const sha256Hex = (bytes: Uint8Array): string => createHash("sha256").update(bytes).digest("hex");

export interface ReceiptFileInput {
  bytes: Uint8Array;
  mimeType: string;
}

/** Original and, when one exists, its thumbnail: every removal must take both. */
const storedObjects = (storagePath: string) => [storagePath, thumbnailPath(storagePath)];

/** Uploads to `<ownerId>/<expenseId>/<uuid>.<ext>` (plus a gallery thumbnail) and records it; removes the objects if the row fails. */
export async function attachReceipt(db: Db, ownerId: string, expenseId: string, file: ReceiptFileInput, receiptId: string = randomUUID()): Promise<ServiceResult<{ id: string }>> {
  const extension = EXTENSIONS[file.mimeType];
  if (!extension) return fail("Formato não suportado. Envie PDF, JPEG, PNG ou WebP.");
  if (file.bytes.byteLength < 1 || file.bytes.byteLength > MAX_RECEIPT_BYTES) return fail("O arquivo deve ter entre 1 byte e 15 MiB.");
  if (!matchesDeclaredType(file.bytes, file.mimeType)) return fail("O conteúdo do arquivo não confere com o formato. Envie PDF, JPEG, PNG ou WebP de verdade.");

  const existing = await db.from("receipts").select("id").eq("id", receiptId).eq("expense_id", expenseId).eq("owner_id", ownerId).maybeSingle();
  if (existing.error) return fail(GENERIC_ERROR);
  if (existing.data) return { ok: true, data: { id: existing.data.id } };
  const storagePath = `${ownerId}/${expenseId}/${receiptId}.${extension}`;
  const uploaded = await db.storage.from("receipts").upload(storagePath, file.bytes, { contentType: file.mimeType, upsert: true });
  if (uploaded.error) return fail(GENERIC_ERROR);
  // The thumbnail only saves bandwidth in the gallery: without it the original is shown, so a failure here is not fatal.
  const thumbnail = await makeThumbnail(file.bytes, file.mimeType);
  if (thumbnail) {
    const thumbUploaded = await db.storage.from("receipts").upload(thumbnailPath(storagePath), thumbnail, { contentType: "image/webp", upsert: true });
    if (thumbUploaded.error) logActionError("attachReceipt thumbnail", thumbUploaded.error);
  }

  const row = await db
    .from("receipts")
    .insert({ id: receiptId, owner_id: ownerId, expense_id: expenseId, storage_path: storagePath, mime_type: file.mimeType, size_bytes: file.bytes.byteLength, content_sha256: sha256Hex(file.bytes) })
    .select("id")
    .single();
  if (row.error) {
    // Another retry may have recorded this exact object while our upload was in flight.
    const replay = await db.from("receipts").select("id").eq("id", receiptId).eq("storage_path", storagePath).eq("owner_id", ownerId).maybeSingle();
    if (replay.data) return { ok: true, data: { id: replay.data.id } };
    await db.storage.from("receipts").remove(storedObjects(storagePath));
    return fail(GENERIC_ERROR);
  }
  return { ok: true, data: { id: row.data.id } };
}

/** Stable ids make replays reuse receipts; rollback only removes attachments absent before this batch. */
export async function attachReceipts(db: Db, ownerId: string, expenseId: string, files: ReceiptFileInput[], creationKey?: string): Promise<ServiceResult<{ ids: string[] }>> {
  const plannedIds = files.map((file, index) => {
    if (!creationKey) return randomUUID();
    const hash = createHash("sha256").update(JSON.stringify([ownerId, expenseId, creationKey, index, file.mimeType])).update(file.bytes).digest("hex");
    // UUIDv8: application-defined, content-bound identity for one slot in this creation command.
    return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-8${hash.slice(13, 16)}-${((parseInt(hash[16], 16) & 3) | 8).toString(16)}${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
  });
  const existing = await db.from("receipts").select("id").eq("expense_id", expenseId);
  if (existing.error) return fail(GENERIC_ERROR);
  const previous = new Set(existing.data.map((row) => row.id));
  const newFiles = files.filter((_, index) => !previous.has(plannedIds[index]));
  const error = receiptFilesError(newFiles.map((file) => file.bytes.byteLength), previous.size);
  if (error) return fail(error);
  for (const [index, file] of files.entries()) {
    const extension = EXTENSIONS[file.mimeType];
    if (!extension) return fail(files.length > 1 ? `foto ${index + 1}: Formato não suportado. Envie PDF, JPEG, PNG ou WebP.` : "Formato não suportado. Envie PDF, JPEG, PNG ou WebP.");
    if (file.bytes.byteLength < 1 || file.bytes.byteLength > MAX_RECEIPT_BYTES) {
      return fail(files.length > 1 ? `foto ${index + 1}: O arquivo deve ter entre 1 byte e 15 MiB.` : "O arquivo deve ter entre 1 byte e 15 MiB.");
    }
    if (!matchesDeclaredType(file.bytes, file.mimeType)) {
      return fail(files.length > 1 ? `foto ${index + 1}: O conteúdo do arquivo não confere com o formato. Envie PDF, JPEG, PNG ou WebP de verdade.` : "O conteúdo do arquivo não confere com o formato. Envie PDF, JPEG, PNG ou WebP de verdade.");
    }
  }
  const results = await Promise.all(files.map((file, index) => attachReceipt(db, ownerId, expenseId, file, plannedIds[index])));
  const failedIndex = results.findIndex((res) => !res.ok);
  if (failedIndex !== -1) {
    const createdIds = results
      .flatMap((res) => (res.ok ? [res.data.id] : []))
      .filter((id) => !previous.has(id));
    await Promise.all(createdIds.map((id) => removeReceipt(db, id)));
    const firstErr = results[failedIndex];
    const message = !firstErr.ok ? firstErr.error : GENERIC_ERROR;
    return fail(files.length > 1 ? `foto ${failedIndex + 1}: ${message}` : message);
  }
  return { ok: true, data: { ids: results.map((res) => (res.ok ? res.data.id : "")) } };
}

/** Checks the whole batch before anything is saved, so a bad batch never half-saves. */
export function receiptFilesError(sizes: number[], existing = 0): string | null {
  if (existing + sizes.length > MAX_RECEIPT_FILES) return `Envie no máximo ${MAX_RECEIPT_FILES} fotos por despesa.`;
  if (sizes.some((size) => size > MAX_RECEIPT_BYTES)) return "Cada foto deve ter até 15 MiB.";
  return null;
}

export async function listReceipts(db: Db, expenseId: string) {
  const res = await db.from("receipts").select("id, storage_path, mime_type").eq("expense_id", expenseId).order("created_at");
  const rows = res.data ?? [];
  if (res.error) return { items: [], failed: true };
  if (!rows.length) return { items: [], failed: false };
  // One request signs every photo; the old per-photo loop cost one round trip each.
  const signed = await db.storage.from("receipts").createSignedUrls(rows.map((row) => row.storage_path), 300);
  const urlByPath = new Map((signed.data ?? []).map((entry) => [entry.path, entry.signedUrl]));
  const items = rows.flatMap((row) => {
    const url = urlByPath.get(row.storage_path);
    return url ? [{ id: row.id, url, mimeType: row.mime_type }] : [];
  });
  return { items, failed: Boolean(signed.error || items.length !== rows.length) };
}

/**
 * Deletes the expense (receipt rows cascade), then its stored objects.
 * Row first: if Storage fails afterwards, only invisible orphan objects remain; the reverse order left an expense with lost photos.
 */
export async function deleteExpenseWithReceipts(db: Db, expenseId: string): Promise<ServiceResult> {
  const rows = await db.from("receipts").select("storage_path").eq("expense_id", expenseId);
  if (rows.error) return fail(GENERIC_ERROR);
  const deleted = await deleteExpense(db, expenseId);
  if (!deleted.ok) return deleted;
  const paths = rows.data.flatMap((row) => storedObjects(row.storage_path));
  if (paths.length) {
    const removed = await db.storage.from("receipts").remove(paths);
    // ponytail: orphans are only logged; add a sweep job if the log shows them piling up
    if (removed.error) logActionError("deleteExpenseWithReceipts", removed.error);
  }
  return { ok: true, data: undefined };
}

/** Delete the row first so a refused deletion cannot destroy the owner's files. */
export async function removeReceipt(db: Db, receiptId: string): Promise<ServiceResult> {
  const removed = await db.from("receipts").delete().eq("id", receiptId).select("storage_path");
  if (removed.error || !removed.data?.length) return fail(GENERIC_ERROR);
  const object = await db.storage.from("receipts").remove(removed.data.flatMap((row) => storedObjects(row.storage_path)));
  // As with expense deletion, failed cleanup leaves orphans, never a broken receipt.
  if (object.error) logActionError("removeReceipt", object.error);
  return { ok: true, data: undefined };
}

export async function countReceipts(db: Db, expenseId: string): Promise<number> {
  const res = await db.from("receipts").select("id", { count: "exact", head: true }).eq("expense_id", expenseId);
  return res.count ?? 0;
}
