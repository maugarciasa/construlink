import type { Db } from "@/modules/shared/result";
import { summarizePayables, type PayablesSummary } from "./payables";

/** Despesas com paid=false da obra (RLS limita ao dono). null se a consulta falhar: nunca afirmar "nada a pagar" sem saber. */
export async function loadPayables(db: Db, workId: string, today: string): Promise<PayablesSummary | null> {
  const res = await db.from("expenses").select("id, description, amount_cents, due_on").eq("work_id", workId).eq("paid", false);
  if (res.error) return null;
  return summarizePayables(res.data, today);
}
