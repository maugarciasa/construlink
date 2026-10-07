import { randomUUID } from "node:crypto";
import { fail, GENERIC_ERROR, type Db, type ServiceResult } from "@/modules/shared/result";

export const MAX_RECEIPT_BYTES = 15 * 1024 * 1024;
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
