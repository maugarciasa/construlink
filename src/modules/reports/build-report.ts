import { monthRange } from "@/lib/dates";
import { OVERDUE_PARTIAL_BADGE_LABEL, PARTIAL_BADGE_LABEL, paymentBadge } from "@/modules/dashboard/payables";

export const MAX_REPORT_ROWS = 5000;
export const TOO_MANY_ROWS_ERROR = "Muitas despesas para exportar. Reduza o período.";

export const SITUATIONS = { pagas: "Pagas", "a-pagar": "A pagar" } as const;
export type Situation = keyof typeof SITUATIONS;
export type ReportFormat = "xlsx" | "pdf";

export interface ReportFilters {
  de?: string;
  ate?: string;
  categoria?: string;
  situacao?: Situation;
}

export interface ExpenseRow {
  occurred_on: string;
  amount_cents: number;
  /** Já pago (pagamentos efetivos); o saldo é amount_cents - paid_cents. */
  paid_cents: number;
  description: string;
  counterparty: string | null;
  category_id: string;
  paid: boolean;
  due_on: string | null;
}

export interface CategoryRow {
  id: string;
  name: string;
  planned_cents: number;
}

/** "Vencida · parcial" é a forma curta de "Vencida · parcialmente paga", para caber na coluna Situação do PDF. */
export type ExpenseStatus = "Paga" | "A pagar" | "Vencida" | "Vencida · parcial" | "Parcialmente paga";

export interface ReportExpense {
  date: string;
  description: string;
  category: string;
  counterparty: string;
  amountCents: number;
  status: ExpenseStatus;
  dueOn: string | null;
}

export interface CategoryTotal {
  name: string;
  plannedCents: number;
  spentCents: number;
  paidCents: number;
  pendingCents: number;
}

export interface Report {
  workName: string;
  periodLabel: string;
  filterLabels: string[];
  expenses: ReportExpense[];
  categories: CategoryTotal[];
  totals: { plannedCents: number; spentCents: number; paidCents: number; pendingCents: number };
}

/** Primeiro dia do mês `de` (inclusive) e primeiro dia do mês seguinte a `ate` (exclusivo), em YYYY-MM-DD. */
export function dateRange(filters: Pick<ReportFilters, "de" | "ate">) {
  return { from: filters.de ? `${filters.de}-01` : undefined, to: filters.ate ? monthRange(filters.ate).to : undefined };
}

const monthLabel = (month: string) => `${month.slice(5, 7)}/${month.slice(0, 4)}`;

export function periodLabel(filters: Pick<ReportFilters, "de" | "ate">) {
  const { de, ate } = filters;
  if (de && ate) return de === ate ? monthLabel(de) : `${monthLabel(de)} a ${monthLabel(ate)}`;
  if (de) return `A partir de ${monthLabel(de)}`;
  if (ate) return `Até ${monthLabel(ate)}`;
  return "Todo o período";
}

export function expenseStatus(paid: boolean, dueOn: string | null, today: string, paidCents = 0): ExpenseStatus {
  const badge = paymentBadge(paid, dueOn, today, paidCents);
  if (!badge) return "Paga";
  if (badge.variant === "danger") return badge.label === OVERDUE_PARTIAL_BADGE_LABEL ? "Vencida · parcial" : "Vencida";
  return badge.label === PARTIAL_BADGE_LABEL ? "Parcialmente paga" : "A pagar";
}

/** Linhas e totais já com os filtros aplicados na consulta; o filtro de categoria também restringe o resumo. */
export function buildReport(input: {
  workName: string;
  filters: ReportFilters;
  expenses: ExpenseRow[];
  categories: CategoryRow[];
  today: string;
}): Report {
  const { filters, today } = input;
  const categories = filters.categoria ? input.categories.filter((c) => c.id === filters.categoria) : input.categories;
  const nameById = new Map(input.categories.map((c) => [c.id, c.name]));

  const expenses: ReportExpense[] = input.expenses.map((e) => ({
    date: e.occurred_on,
    description: e.description,
    category: nameById.get(e.category_id) ?? "",
    counterparty: e.counterparty ?? "",
    amountCents: e.amount_cents,
    status: expenseStatus(e.paid, e.due_on, today, e.paid_cents),
    dueOn: e.paid ? null : e.due_on,
  }));

  const sums = new Map<string, { spent: number; paid: number; pending: number }>();
  for (const e of input.expenses) {
    const sum = sums.get(e.category_id) ?? { spent: 0, paid: 0, pending: 0 };
    sum.spent += e.amount_cents;
    sum.paid += e.paid_cents;
    sum.pending += e.amount_cents - e.paid_cents;
    sums.set(e.category_id, sum);
  }
  const totalsByCategory: CategoryTotal[] = categories.map((c) => {
    const sum = sums.get(c.id);
    return { name: c.name, plannedCents: c.planned_cents, spentCents: sum?.spent ?? 0, paidCents: sum?.paid ?? 0, pendingCents: sum?.pending ?? 0 };
  });

  const filterLabels: string[] = [];
  if (filters.categoria) filterLabels.push(`Categoria: ${nameById.get(filters.categoria) ?? "—"}`);
  if (filters.situacao) filterLabels.push(`Situação: ${SITUATIONS[filters.situacao]}`);

  return {
    workName: input.workName,
    periodLabel: periodLabel(filters),
    filterLabels,
    expenses,
    categories: totalsByCategory,
    totals: {
      plannedCents: totalsByCategory.reduce((s, c) => s + c.plannedCents, 0),
      spentCents: input.expenses.reduce((s, e) => s + e.amount_cents, 0),
      paidCents: input.expenses.reduce((s, e) => s + e.paid_cents, 0),
      pendingCents: input.expenses.reduce((s, e) => s + (e.amount_cents - e.paid_cents), 0),
    },
  };
}

/** Texto que o Excel interpretaria como fórmula ganha `'` na frente. */
export function neutralizeFormula(text: string) {
  return /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
}

/** Nome de arquivo ASCII: sem acento, barra, aspas ou caracteres de controle. */
export function reportFileName(workName: string, format: ReportFormat, filters: Pick<ReportFilters, "de" | "ate"> = {}) {
  const slug = workName
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/, "");
  const period = [filters.de, filters.ate].filter(Boolean).join("_a_");
  return `relatorio-${slug || "obra"}${period ? `-${period}` : ""}.${format}`;
}
