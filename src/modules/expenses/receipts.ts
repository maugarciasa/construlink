import { randomUUID } from "node:crypto";
import { fail, GENERIC_ERROR, type Db, type ServiceResult } from "@/modules/shared/result";

export const MAX_RECEIPT_BYTES = 15 * 1024 * 1024;
export const MAX_RECEIPT_FILES = 5;
const EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};

export interface ReceiptFileInput {
  bytes: Uint8Array;
  mimeType: string;
}

/** Uploads to `<ownerId>/<expenseId>/<uuid>.<ext>` and records it; removes the object if the row fails. */
export async function attachReceipt(db: Db, ownerId: string, expenseId: string, file: ReceiptFileInput): Promise<ServiceResult<{ id: string }>> {
  const extension = EXTENSIONS[file.mimeType];
  if (!extension) return fail("Formato não suportado. Envie PDF, JPEG, PNG ou WebP.");
  if (file.bytes.byteLength < 1 || file.bytes.byteLength > MAX_RECEIPT_BYTES) return fail("O arquivo deve ter entre 1 byte e 15 MiB.");

  const storagePath = `${ownerId}/${expenseId}/${randomUUID()}.${extension}`;
  const uploaded = await db.storage.from("receipts").upload(storagePath, file.bytes, { contentType: file.mimeType });
  if (uploaded.error) return fail(GENERIC_ERROR);

  const row = await db
    .from("receipts")
    .insert({ owner_id: ownerId, expense_id: expenseId, storage_path: storagePath, mime_type: file.mimeType, size_bytes: file.bytes.byteLength })
    .select("id")
    .single();
  if (row.error) {
    await db.storage.from("receipts").remove([storagePath]);
    return fail(GENERIC_ERROR);
  }
  return { ok: true, data: { id: row.data.id } };
}

/** All or nothing: if one file fails, the ones attached in this call are removed, so a retry never duplicates. */
export async function attachReceipts(db: Db, ownerId: string, expenseId: string, files: ReceiptFileInput[]): Promise<ServiceResult<{ ids: string[] }>> {
  const ids: string[] = [];
  for (const [index, file] of files.entries()) {
    const attached = await attachReceipt(db, ownerId, expenseId, file);
    if (!attached.ok) {
      for (const id of ids) await removeReceipt(db, id);
      return fail(files.length > 1 ? `foto ${index + 1}: ${attached.error}` : attached.error);
    }
    ids.push(attached.data.id);
  }
  return { ok: true, data: { ids } };
}

/** Checks the whole batch before anything is saved, so a bad batch never half-saves. */
export function receiptFilesError(sizes: number[], existing = 0): string | null {
  if (existing + sizes.length > MAX_RECEIPT_FILES) return `Envie no máximo ${MAX_RECEIPT_FILES} fotos por despesa.`;
  if (sizes.some((size) => size > MAX_RECEIPT_BYTES)) return "Cada foto deve ter até 15 MiB.";
  return null;
}

export async function listReceipts(db: Db, expenseId: string) {
  const rows = await db.from("receipts").select("id, storage_path, mime_type").eq("expense_id", expenseId).order("created_at");
  const receipts = [];
  for (const row of rows.data ?? []) {
    const signed = await db.storage.from("receipts").createSignedUrl(row.storage_path, 300);
    if (signed.data) receipts.push({ id: row.id, url: signed.data.signedUrl, mimeType: row.mime_type });
  }
  return receipts;
}

/** Deletes the expense's stored objects. Call before deleting the expense (rows cascade, objects do not). */
export async function removeReceiptObjects(db: Db, expenseId: string): Promise<void> {
  const rows = await db.from("receipts").select("storage_path").eq("expense_id", expenseId);
  const paths = (rows.data ?? []).map((row) => row.storage_path);
  if (paths.length) await db.storage.from("receipts").remove(paths);
}

/** Removes one receipt: the stored object and its row. RLS limits it to the owner. */
export async function removeReceipt(db: Db, receiptId: string): Promise<ServiceResult> {
  const row = await db.from("receipts").select("storage_path").eq("id", receiptId).maybeSingle();
  if (row.error || !row.data) return fail(GENERIC_ERROR);
  const removed = await db.from("receipts").delete().eq("id", receiptId).select("id");
  if (removed.error || removed.data.length === 0) return fail(GENERIC_ERROR);
  await db.storage.from("receipts").remove([row.data.storage_path]);
  return { ok: true, data: undefined };
}

export async function countReceipts(db: Db, expenseId: string): Promise<number> {
  const res = await db.from("receipts").select("id", { count: "exact", head: true }).eq("expense_id", expenseId);
  return res.count ?? 0;
}
