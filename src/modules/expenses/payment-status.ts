export type PaymentSituation = "pendente" | "parcial" | "quitada";

export const SITUATION_LABEL = { pendente: "Pendente", parcial: "Parcialmente paga", quitada: "Quitada" } as const;

/** Valores em centavos. Sem nada pago é pendente; pago igual ao total é quitada; o resto é parcial. */
export function paymentSituation(amountCents: number, paidCents: number): PaymentSituation {
  if (paidCents <= 0) return "pendente";
  return paidCents >= amountCents ? "quitada" : "parcial";
}

/** Percentual inteiro, arredondado para baixo. Só chega a 100 quando quitada. */
export function paidPercent(amountCents: number, paidCents: number): number {
  if (paidCents <= 0 || amountCents <= 0) return 0;
  if (paidCents >= amountCents) return 100;
  return Math.floor((paidCents * 100) / amountCents);
}

/** Lançamento como a tela lê de `expense_payments` (ver PAYMENT_COLUMNS). */
export interface PaymentRow {
  id: string;
  paid_on: string;
  amount_cents: number;
  method: string | null;
  description: string | null;
  corrects_id: string | null;
  reversed_at: string | null;
  reversal_reason: string | null;
}
