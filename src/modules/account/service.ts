import { logActionError } from "@/lib/log";
import { fail, type Db, type ServiceResult } from "@/modules/shared/result";
import { thumbnailPath } from "@/modules/expenses/receipt-thumbnail";

export const WRONG_PASSWORD = "Senha incorreta.";
export const DELETE_ERROR = "Não foi possível excluir a conta. Tente de novo.";
const PAGE = 1000;

/**
 * Checks the password, removes every stored photo, then deletes the user (rows cascade).
 * Photos go first: once the user is gone, Storage RLS no longer lets anyone remove them.
 * If the RPC fails after the photos, a retry finishes the job.
 */
export async function deleteAccount(db: Db, userId: string, email: string, password: string): Promise<ServiceResult> {
  const checked = await db.auth.signInWithPassword({ email, password });
  if (checked.error) {
    if (checked.error.code === "invalid_credentials") return fail(WRONG_PASSWORD);
    logActionError("deleteAccount reauth", checked.error);
    return fail(DELETE_ERROR);
  }

  for (let from = 0; ; from += PAGE) {
    const rows = await db.from("receipts").select("storage_path").eq("owner_id", userId).order("id").range(from, from + PAGE - 1);
    if (rows.error) return fail(DELETE_ERROR);
    if (rows.data.length) {
      const removed = await db.storage.from("receipts").remove(rows.data.flatMap((row) => [row.storage_path, thumbnailPath(row.storage_path)]));
      if (removed.error) {
        logActionError("deleteAccount storage", removed.error);
        return fail(DELETE_ERROR);
      }
    }
    if (rows.data.length === 0) break;
  }

  // Ownership belongs to the work, not to the uploader. A launcher's files in
  // somebody else's work survive deletion of the launcher's account.
  for (let from = 0; ; from += PAGE) {
    const rows = await db.from("work_files").select("storage_path").eq("owner_id", userId).order("id").range(from, from + PAGE - 1);
    if (rows.error) return fail(DELETE_ERROR);
    if (rows.data.length) {
      const removed = await db.storage.from("work-files").remove(rows.data.map((row) => row.storage_path));
      if (removed.error) {
        logActionError("deleteAccount work-files storage", removed.error);
        return fail(DELETE_ERROR);
      }
    }
    if (rows.data.length === 0) break;
  }

  // Also collect unreferenced uploads/thumbnails. Enumerate each folder fully
  // before removal so offset pagination cannot skip entries as objects disappear.
  for (const bucket of ["receipts", "work-files"]) {
    const folders = [userId];
    const objects: string[] = [];
    for (let index = 0; index < folders.length; index++) {
      const prefix = folders[index];
      for (let offset = 0; ; offset += PAGE) {
        const listed = await db.storage.from(bucket).list(prefix, { limit: PAGE, offset, sortBy: { column: "name", order: "asc" } });
        if (listed.error || !listed.data) return fail(DELETE_ERROR);
        for (const object of listed.data) {
          const path = `${prefix}/${object.name}`;
          if (object.id === null) folders.push(path);
          else objects.push(path);
        }
        if (listed.data.length < PAGE) break;
      }
    }
    for (let offset = 0; offset < objects.length; offset += PAGE) {
      const removed = await db.storage.from(bucket).remove(objects.slice(offset, offset + PAGE));
      if (removed.error) return fail(DELETE_ERROR);
    }
  }

  const deleted = await db.rpc("delete_my_account");
  if (deleted.error) return fail(DELETE_ERROR);
  await db.auth.signOut({ scope: "local" });
  return { ok: true, data: undefined };
}

/** Dados do próprio usuário em JSON (a função do banco confere auth.uid()). */
export const exportMyData = (db: Db) => db.rpc("export_my_data");
