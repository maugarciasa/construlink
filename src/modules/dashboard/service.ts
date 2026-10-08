import type { Db } from "@/modules/shared/result";
import { summarizePayables, type PayablesSummary, type PendingExpense } from "./payables";

/** Despesas com paid=false da obra (RLS limita ao dono). null se a consulta falhar: nunca afirmar "nada a pagar" sem saber. */
export async function loadPayables(db: Db, workId: string, today: string): Promise<PayablesSummary | null> {
  const rows: PendingExpense[] = [];
  const pageSize = 1000;
  for (let offset = 0; ; offset += pageSize) {
    const res = await db.from("expenses").select("id, description, amount_cents, due_on")
      .eq("work_id", workId).eq("paid", false).order("id").range(offset, offset + pageSize - 1);
    if (res.error) return null;
    rows.push(...res.data);
    if (res.data.length < pageSize) return summarizePayables(rows, today);
  }
}
