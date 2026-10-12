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

  const deleted = await db.rpc("delete_my_account");
  if (deleted.error) return fail(DELETE_ERROR);
  await db.auth.signOut({ scope: "local" });
  return { ok: true, data: undefined };
}

/** Dados do próprio usuário em JSON (a função do banco confere auth.uid()). */
export const exportMyData = (db: Db) => db.rpc("export_my_data");
