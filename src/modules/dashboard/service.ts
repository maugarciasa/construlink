import type { Db } from "@/modules/shared/result";
import { summarizePayables, type PayablesSummary } from "./payables";

/** Despesas com paid=false da obra (RLS limita ao dono). */
export async function loadPayables(db: Db, workId: string, today: string): Promise<PayablesSummary> {
  const res = await db.from("expenses").select("id, description, amount_cents, due_on").eq("work_id", workId).eq("paid", false);
  return summarizePayables(res.data ?? [], today);
}
