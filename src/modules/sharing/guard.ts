import { getSession } from "@/lib/supabase/server";
import { type ActionState, type Db, NOT_SIGNED_IN } from "@/modules/shared/result";
import { canLaunchExpense, getWorkAccess, type WorkAccess } from "./access";
import { READ_ONLY_ERROR } from "./invite";

export type WorkSession = { db: Db; userId: string; access: WorkAccess };

/**
 * Porta única de escrita por papel: sem sessão, sem acesso à obra ou papel insuficiente devolve o erro
 * que a ação repassa (fecha por padrão). `owner` = só o dono; `launcher` = dono ou lançador.
 */
export async function requireWorkRole(workId: string, need: "owner" | "launcher"): Promise<WorkSession | ActionState> {
  const s = await getSession();
  if (!s) return NOT_SIGNED_IN;
  const access = await getWorkAccess(s.db, s.userId, workId);
  const allowed = access && (need === "owner" ? access.role === "owner" : canLaunchExpense(access.role));
  if (!access || !allowed) return { error: READ_ONLY_ERROR };
  return { db: s.db, userId: s.userId, access };
}
