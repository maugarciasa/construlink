import { z } from "zod";
import type { Db } from "@/modules/shared/result";

export const ARCHIVED_WORK_ERROR = "Obra arquivada. Reative para lançar despesas.";

/** Obra arquivada não recebe despesa nova (o banco também recusa; aqui sai a mensagem certa). */
export async function isArchivedWork(db: Db, workId: string): Promise<boolean> {
  if (!z.uuid().safeParse(workId).success) return false;
  const { data } = await db.from("works").select("status").eq("id", workId).maybeSingle();
  return data?.status === "archived";
}
