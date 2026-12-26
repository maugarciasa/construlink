import Link from "next/link";
import { Badge, NumericText } from "@/components/ui";
import { formatBRL, formatDateBR } from "@/lib/format";
import { PAYMENT_METHODS } from "./schema";
import { formatRegisteredAt, paidPercent, paymentSituation, SITUATION_LABEL, type PaymentRow } from "./payment-status";
import { ReversePaymentButton } from "./reverse-payment-button";

/** Mesmas cores do selo da lista (`paymentBadge`). */
const SITUATION_VARIANT = { pendente: "warning", parcial: "warning", quitada: "success" } as const;

/** dd/mm, como aparece em "Corrige pagamento de dd/mm". */
const shortDate = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
/** Dia do estorno no fuso de Brasília (o timestamp vem em UTC). */
const reversedDay = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });

/**
 * Resumo e histórico de uma despesa parcial. `payments` null = sem histórico (lançador);
 * as ações só aparecem com `canManage` (dono, obra ativa).
 */
export function PaymentPanel({
  workId,
  expense,
  payments,
  canManage,
  correctingId,
}: {
  workId: string;
  expense: { id: string; amount_cents: number; paid_cents: number };
  payments: PaymentRow[] | null;
  canManage: boolean;
  correctingId?: string;
}) {
  const total = expense.amount_cents;
  const paid = expense.paid_cents;
  const remaining = total - paid;
  const situation = paymentSituation(total, paid);
  const percent = paidPercent(total, paid);
  const dayOf = new Map((payments ?? []).map((p) => [p.id, p.paid_on]));

  return (
    <section aria-labelledby="payment-panel-title" className="grid gap-4 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold" id="payment-panel-title">Pagamentos</h2>
        <Badge variant={SITUATION_VARIANT[situation]}>{SITUATION_LABEL[situation]}</Badge>
      </div>

      <dl className="grid grid-cols-2 gap-3">
        <div className="grid gap-0.5">
          <dt className="text-sm text-[var(--muted)]">Valor total</dt>
          <dd className="text-base font-semibold"><NumericText>{formatBRL(total)}</NumericText></dd>
        </div>
        <div className="grid gap-0.5">
          <dt className="text-sm text-[var(--muted)]">Pago</dt>
          <dd className="text-base font-semibold"><NumericText>{formatBRL(paid)}</NumericText></dd>
        </div>
        <div className="grid gap-0.5">
          <dt className="text-sm text-[var(--muted)]">Restante</dt>
          <dd className="text-base font-semibold"><NumericText>{formatBRL(remaining)}</NumericText></dd>
        </div>
        <div className="grid gap-0.5">
          <dt className="text-sm text-[var(--muted)]">% quitado</dt>
          <dd className="text-base font-semibold"><NumericText>{percent}%</NumericText></dd>
        </div>
      </dl>
      <progress aria-label={`${percent}% quitado`} className="budget-progress" max={100} value={percent} />

      {payments ? (
        <div className="grid gap-3">
          <h3 className="text-base font-bold">Histórico</h3>
          {payments.length ? (
            <ol className="grid gap-2">
              {payments.map((p) => {
                const reversed = p.reversed_at !== null;
                const method = p.method ? PAYMENT_METHODS[p.method as keyof typeof PAYMENT_METHODS] : null;
                const correctedDay = p.corrects_id ? dayOf.get(p.corrects_id) : undefined;
                return (
                  <li className="grid gap-2 rounded-xl border border-[var(--line)] p-3" key={p.id}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className={`font-semibold ${reversed ? "text-[var(--muted)]" : ""}`}>
                        {formatDateBR(p.paid_on)} · {p.description || "Pagamento"}
                      </p>
                      <span className="text-base font-semibold">
                        {reversed ? <s><NumericText>{formatBRL(p.amount_cents)}</NumericText></s> : <NumericText>{formatBRL(p.amount_cents)}</NumericText>}
                      </span>
                    </div>
                    <p className="text-sm text-[var(--muted)]">Registrado em {formatRegisteredAt(p.created_at)}</p>
                    {p.notes ? <p className="break-words text-sm">{p.notes}</p> : null}
                    {method || reversed || correctedDay || correctingId === p.id ? (
                      <div className="flex flex-wrap items-center gap-2 text-sm text-[var(--muted)]">
                        {method ? <span>{method}</span> : null}
                        {reversed ? <Badge variant="danger">Estornado</Badge> : null}
                        {correctingId === p.id ? <Badge variant="info">Em correção</Badge> : null}
                        {correctedDay ? <span>Corrige pagamento de {shortDate(correctedDay)}</span> : null}
                      </div>
                    ) : null}
                    {reversed ? (
                      <p className="text-sm text-[var(--muted)]">
                        Estornado em {reversedDay(p.reversed_at!)}{p.reversal_reason ? `: ${p.reversal_reason}` : ""}
                      </p>
                    ) : null}
                    {canManage && !reversed ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <Link aria-label={`Corrigir pagamento de ${formatDateBR(p.paid_on)}`} className="ui-button ui-button-secondary" href={`/obras/${workId}/despesas/${expense.id}?corrigir=${p.id}#pagamento-form`}>
                          Corrigir
                        </Link>
                        <ReversePaymentButton label={`Estornar pagamento de ${formatDateBR(p.paid_on)}`} paymentId={p.id} workId={workId} />
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ol>
          ) : (
            <p className="text-sm text-[var(--muted)]">Nenhum pagamento registrado ainda.</p>
          )}
        </div>
      ) : null}
    </section>
  );
}
