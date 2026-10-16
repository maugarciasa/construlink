import { readAllPages } from "@/modules/shared/pagination";
import type { Db } from "@/modules/shared/result";
import { summarizePayables, type PayablesSummary } from "./payables";

/** Despesas com paid=false da obra (RLS limita ao dono). null se a consulta falhar: nunca afirmar "nada a pagar" sem saber. */
export async function loadPayables(db: Db, workId: string, today: string): Promise<PayablesSummary | null> {
  const rows = await readAllPages((from, to) =>
    db.from("expenses").select("id, description, amount_cents, paid_cents, due_on").eq("work_id", workId).eq("paid", false).order("id").range(from, to),
  );
  // saldo: o total menos o já pago (despesa parcial)
  return rows ? summarizePayables(rows.map((r) => ({ id: r.id, description: r.description, amount_cents: r.amount_cents - r.paid_cents, due_on: r.due_on })), today) : null;
}
