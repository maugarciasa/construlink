import { readAllPages } from "@/modules/shared/pagination";
import type { Db } from "@/modules/shared/result";
import { summarizePayables, type PayablesSummary } from "./payables";
import { forecastWork, type CategoryForecast, type CategoryForecastInput } from "./overrun";

/** Despesas com paid=false da obra (RLS limita ao dono). null se a consulta falhar: nunca afirmar "nada a pagar" sem saber. */
export async function loadPayables(db: Db, workId: string, today: string): Promise<PayablesSummary | null> {
  const rows = await readAllPages((from, to) =>
    db.from("expenses").select("id, description, amount_cents, paid_cents, due_on").eq("work_id", workId).eq("paid", false).order("id").range(from, to),
  );
  // saldo: o total menos o já pago (despesa parcial)
  return rows ? summarizePayables(rows.map((r) => ({ id: r.id, description: r.description, amount_cents: r.amount_cents - r.paid_cents, due_on: r.due_on })), today) : null;
}

function fourMonthsAgoStart(today: string): string {
  const ymIndex = Number(today.slice(0, 4)) * 12 + Number(today.slice(5, 7)) - 1;
  const startIdx = ymIndex - 4;
  const y = Math.floor(startIdx / 12);
  const m = String((startIdx % 12) + 1).padStart(2, "0");
  return `${y}-${m}-01`;
}

export async function loadCategoryForecasts(
  db: Db,
  workId: string,
  today: string,
  expectedEndOn: string | null,
): Promise<CategoryForecast[] | null> {
  if (!db || typeof db.from !== "function") return null;
  const totalsRes = await db
    .from("work_category_totals")
    .select("category_id, name, planned_cents, spent_cents")
    .eq("work_id", workId);
  if (totalsRes.error || !totalsRes.data) return null;

  const since = fourMonthsAgoStart(today);
  const expenses = await readAllPages((from, to) =>
    db
      .from("expenses")
      .select("category_id, amount_cents, occurred_on")
      .eq("work_id", workId)
      .gte("occurred_on", since)
      .order("id")
      .range(from, to),
  );
  if (!expenses) return null;

  const monthlyByCategory: Record<string, Record<string, number>> = {};
  for (const exp of expenses) {
    if (!exp.category_id) continue;
    const ym = exp.occurred_on.slice(0, 7);
    if (!monthlyByCategory[exp.category_id]) monthlyByCategory[exp.category_id] = {};
    monthlyByCategory[exp.category_id][ym] = (monthlyByCategory[exp.category_id][ym] ?? 0) + exp.amount_cents;
  }

  const inputs: CategoryForecastInput[] = totalsRes.data
    .filter((row): row is typeof row & { category_id: string; name: string } => Boolean(row.category_id && row.name))
    .map((row) => ({
      name: row.name,
      plannedCents: row.planned_cents ?? 0,
      spentCents: row.spent_cents ?? 0,
      monthlyCents: monthlyByCategory[row.category_id] ?? {},
    }));

  return forecastWork(inputs, { today, expectedEndOn });
}
