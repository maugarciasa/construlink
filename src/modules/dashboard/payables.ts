import { addDaysISO } from "@/lib/dates";

export interface PendingExpense {
  id: string;
  description: string;
  /** Saldo a pagar (valor total menos o já pago). */
  amount_cents: number;
  due_on: string | null;
}

export interface PayablesSummary {
  totalCents: number;
  count: number;
  /** Da mais antiga para a mais recente. */
  overdue: PendingExpense[];
  upcoming: PendingExpense[];
}

const UPCOMING_DAYS = 7;
export const PARTIAL_BADGE_LABEL = "Parcialmente paga";
export const OVERDUE_PARTIAL_BADGE_LABEL = "Vencida · parcialmente paga";

/** Vencida: vencimento antes de hoje. Próximos: vence de hoje até hoje + 7 dias, do mais próximo ao mais distante. */
export function summarizePayables(rows: PendingExpense[], today: string): PayablesSummary {
  const limit = addDaysISO(today, UPCOMING_DAYS);
  const dueBetween = (from: string, to: string) => rows
    .filter((r) => r.due_on !== null && r.due_on >= from && r.due_on <= to)
    .sort((a, b) => (a.due_on as string).localeCompare(b.due_on as string));
  return {
    totalCents: rows.reduce((sum, r) => sum + r.amount_cents, 0),
    count: rows.length,
    overdue: dueBetween("", addDaysISO(today, -1)),
    upcoming: dueBetween(today, limit),
  };
}

export type PaymentBadge = { label: string; variant: "warning" | "danger" };

/**
 * Selo da despesa na lista: nada se paga; "Vencida" se o vencimento passou (com "· parcialmente paga" se já há
 * pagamento parcial); "Parcialmente paga" se há pagamento parcial; senão "A pagar" (com a data, se houver).
 */
export function paymentBadge(paid: boolean, dueOn: string | null, today: string, paidCents = 0): PaymentBadge | null {
  if (paid) return null;
  if (dueOn !== null && dueOn < today) {
    return { label: paidCents > 0 ? OVERDUE_PARTIAL_BADGE_LABEL : "Vencida", variant: "danger" };
  }
  if (paidCents > 0) return { label: PARTIAL_BADGE_LABEL, variant: "warning" };
  if (dueOn === null) return { label: "A pagar", variant: "warning" };
  return { label: `A pagar · vence ${dueOn.slice(8, 10)}/${dueOn.slice(5, 7)}`, variant: "warning" };
}
