import { fail, GENERIC_ERROR, type Db, type ServiceResult } from "@/modules/shared/result";
import { readAllPages } from "@/modules/shared/pagination";
import { dateRange, MAX_REPORT_ROWS, TOO_MANY_ROWS_ERROR, type CategoryRow, type ExpenseRow, type ReportFilters } from "./build-report";

export interface ReportData {
  workName: string;
  categories: CategoryRow[];
  expenses: ExpenseRow[];
}

export type LoadReportResult = ServiceResult<ReportData> | { ok: false; error: string; notFound: true };

const PAGE_SIZE = 1000; // teto de linhas por resposta do PostgREST

/** Carrega obra, categorias e despesas filtradas (RLS limita ao dono). Mais de `maxRows` despesas vira erro, não corte silencioso. */
export async function loadReportData(db: Db, workId: string, filters: ReportFilters, maxRows = MAX_REPORT_ROWS): Promise<LoadReportResult> {
  const work = await db.from("works").select("name").eq("id", workId).maybeSingle();
  if (work.error) return fail(GENERIC_ERROR);
  if (!work.data) return { ok: false, error: "Obra não encontrada.", notFound: true };

  const [categories, expenseResult] = await Promise.all([
    readAllPages((from, to) =>
      db.from("work_category_totals").select("category_id, name, planned_cents, position")
        .eq("work_id", workId).order("position").order("category_id").range(from, to),
    ),
    readReportExpenses(db, workId, filters, maxRows),
  ]);
  if (!categories) return fail(GENERIC_ERROR);
  if (!expenseResult.ok) return expenseResult;

  return {
    ok: true,
    data: {
      workName: work.data.name,
      categories: categories.map((c) => ({ id: c.category_id ?? "", name: c.name ?? "", planned_cents: c.planned_cents ?? 0 })),
      expenses: expenseResult.data,
    },
  };
}

async function readReportExpenses(db: Db, workId: string, filters: ReportFilters, maxRows: number): Promise<ServiceResult<ExpenseRow[]>> {
  const { from, to } = dateRange(filters);
  const expenses: ExpenseRow[] = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    let query = db
      .from("expenses")
      .select("occurred_on, amount_cents, paid_cents, description, counterparty, category_id, paid, due_on")
      .eq("work_id", workId);
    if (from) query = query.gte("occurred_on", from);
    if (to) query = query.lt("occurred_on", to);
    if (filters.categoria) query = query.eq("category_id", filters.categoria);
    // "pagas" também traz a parcial com algum pagamento (paid_cents > 0): ela aparece como Parcialmente paga e soma o pago
    if (filters.situacao === "pagas") query = query.or("paid.eq.true,paid_cents.gt.0");
    else if (filters.situacao) query = query.eq("paid", false);
    const page = await query
      .order("occurred_on", { ascending: true })
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(offset, offset + PAGE_SIZE - 1);
    if (page.error) return fail(GENERIC_ERROR);
    expenses.push(...page.data);
    if (expenses.length > maxRows) return fail(TOO_MANY_ROWS_ERROR);
    if (page.data.length < PAGE_SIZE) break;
  }

  return { ok: true, data: expenses };
}
