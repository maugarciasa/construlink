export interface PendingExpense {
  id: string;
  description: string;
  amount_cents: number;
  due_on: string | null;
}

export interface PayablesSummary {
  totalCents: number;
  count: number;
  overdueCount: number;
  upcoming: PendingExpense[];
}

export const UPCOMING_DAYS = 7;

export function addDaysISO(iso: string, days: number) {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Vencida: vencimento antes de hoje. Próximos: vence de hoje até hoje + 7 dias, do mais próximo ao mais distante. */
export function summarizePayables(rows: PendingExpense[], today: string): PayablesSummary {
  const limit = addDaysISO(today, UPCOMING_DAYS);
  return {
    totalCents: rows.reduce((sum, r) => sum + r.amount_cents, 0),
    count: rows.length,
    overdueCount: rows.filter((r) => r.due_on !== null && r.due_on < today).length,
    upcoming: rows
      .filter((r) => r.due_on !== null && r.due_on >= today && r.due_on <= limit)
      .sort((a, b) => (a.due_on as string).localeCompare(b.due_on as string)),
  };
}

export type PaymentBadge = { label: string; variant: "warning" | "danger" };

/** Selo da despesa na lista: nada se paga; "Vencida" se o vencimento passou. */
export function paymentBadge(paid: boolean, dueOn: string | null, today: string): PaymentBadge | null {
  if (paid) return null;
  if (dueOn === null) return { label: "A pagar", variant: "warning" };
  if (dueOn < today) return { label: "Vencida", variant: "danger" };
  return { label: `A pagar · vence ${dueOn.slice(8, 10)}/${dueOn.slice(5, 7)}`, variant: "warning" };
}
