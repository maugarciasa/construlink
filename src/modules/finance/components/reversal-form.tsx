"use client";

import { useActionState } from "react";
import { Button, FieldLabel, Input } from "@/components/ui";
import { formatCents } from "@/modules/budget/format";
import { reversePaymentAllocationAction, type FinanceActionState } from "../actions";

function centsAsInput(cents: string) {
  const amount = BigInt(cents);
  return `${amount / BigInt(100)},${String(amount % BigInt(100)).padStart(2, "0")}`;
}

export function ReversalForm({
  workId,
  sourceEventId,
  paymentId,
  installmentId,
  maximumCents,
  dueOn,
  today,
  idempotencyKey,
}: {
  workId: string;
  sourceEventId: string;
  paymentId: string;
  installmentId: string;
  maximumCents: string;
  dueOn: string;
  today: string;
  idempotencyKey: string;
}) {
  const [state, action, pending] = useActionState<FinanceActionState, FormData>(reversePaymentAllocationAction, {});
  if (maximumCents === "0") return <p className="finance-help">Esta parcela não tem saldo reversível.</p>;
  const id = `${paymentId}-${installmentId}`;
  return (
    <details className="finance-payment-details">
      <summary>Estornar pagamento desta parcela</summary>
      <p className="finance-help">Máximo reversível: {formatCents(maximumCents)} · Vencimento {dueOn}</p>
      <form action={action} className="finance-inline-form">
        <input name="workId" type="hidden" value={workId} />
        <input name="sourceEventId" type="hidden" value={sourceEventId} />
        <input name="paymentId" type="hidden" value={paymentId} />
        <input name="installmentId" type="hidden" value={installmentId} />
        <input name="idempotencyKey" type="hidden" value={state.nextIdempotencyKey ?? idempotencyKey} />
        <div className="finance-field">
          <FieldLabel htmlFor={`reverse-amount-${id}`}>Valor do estorno (R$)</FieldLabel>
          <Input defaultValue={centsAsInput(maximumCents)} id={`reverse-amount-${id}`} inputMode="decimal" max={centsAsInput(maximumCents)} name="amount" required />
        </div>
        <div className="finance-field">
          <FieldLabel htmlFor={`reverse-date-${id}`}>Data do estorno</FieldLabel>
          <Input defaultValue={today} id={`reverse-date-${id}`} name="occurredOn" required type="date" />
        </div>
        <div className="finance-field">
          <FieldLabel htmlFor={`reverse-reason-${id}`}>Motivo do estorno</FieldLabel>
          <Input autoComplete="off" id={`reverse-reason-${id}`} maxLength={1000} name="reason" required />
        </div>
        {state.error ? <p className="finance-feedback finance-error" role="alert">{state.error}</p> : null}
        {state.success ? <p className="finance-feedback finance-success" role="status">{state.success}</p> : null}
        <Button disabled={pending} type="submit" variant="secondary">{pending ? "Registrando…" : "Registrar estorno"}</Button>
      </form>
    </details>
  );
}
