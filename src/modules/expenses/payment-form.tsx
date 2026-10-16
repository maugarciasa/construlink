"use client";

import { startTransition, useActionState, useEffect, useRef, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button, Card, FieldError, FieldLabel, Input, NumericText } from "@/components/ui";
import { centsToInput, formatBRL, formatDateBR } from "@/lib/format";
import { FieldMessages } from "@/modules/shared/field-messages";
import { fieldErrorProps } from "@/modules/shared/field-errors";
import type { ActionState } from "@/modules/shared/result";
import { registerPaymentAction } from "./actions";
import { PAYMENT_METHODS } from "./schema";
import type { PaymentRow } from "./payment-status";

/**
 * Registra um pagamento. Cada tentativa tem uma requestKey: repetir o envio (clique duplo, resposta
 * perdida) devolve o mesmo lançamento. Com `correcting`, o envio também estorna o lançamento antigo.
 */
export function PaymentForm({
  workId,
  expenseId,
  remainingCents,
  today,
  correcting,
}: {
  workId: string;
  expenseId: string;
  remainingCents: number;
  today: string;
  correcting?: PaymentRow;
}) {
  const router = useRouter();
  const [state, save, saving] = useActionState<ActionState, FormData>(registerPaymentAction, {});
  const formRef = useRef<HTMLFormElement>(null);
  const amountRef = useRef<HTMLInputElement>(null);
  const requestKeyRef = useRef<string | undefined>(undefined);
  // Ao corrigir, o saldo disponível inclui o valor do lançamento que será estornado.
  const limitCents = remainingCents + (correcting?.amount_cents ?? 0);
  // Resultado de sucesso já tratado: o efeito roda de novo quando a correção muda, e não deve limpar o form outra vez.
  const handledSuccess = useRef<ActionState | null>(null);

  // O form é remontado ao trocar de correção (key), então o defaultValue do valor vale para cada modo.
  useEffect(() => {
    if (!state.success || handledSuccess.current === state) return;
    handledSuccess.current = state;
    requestKeyRef.current = undefined;
    formRef.current?.reset();
    // Sai do modo correção: a URL volta à despesa, e o formulário remonta limpo.
    if (correcting) router.replace(`/obras/${workId}/despesas/${expenseId}#pagamento-form`);
  }, [state, correcting, expenseId, router, workId]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = new FormData(event.currentTarget);
    body.set("requestKey", (requestKeyRef.current ??= crypto.randomUUID()));
    startTransition(() => save(body));
  }

  const invalid = state.error && state.fieldErrors ? state.fieldErrors : undefined;

  return (
    <Card className="grid gap-4" id="pagamento-form">
      <div className="grid gap-1">
        <h2 className="text-lg font-bold">{correcting ? "Corrigir pagamento" : "Registrar pagamento"}</h2>
        <p aria-live="polite" className="text-sm text-[var(--muted)]">
          Saldo devedor: <NumericText>{formatBRL(limitCents)}</NumericText>
        </p>
        {correcting ? (
          <p className="text-sm text-[var(--muted)]">
            Corrigindo o pagamento de {formatDateBR(correcting.paid_on)}. Ele fica no histórico como estornado e este lança o valor certo.
          </p>
        ) : null}
      </div>

      <form className="grid gap-4" key={correcting?.id ?? "novo"} onSubmit={submit} ref={formRef}>
        <input name="workId" type="hidden" value={workId} />
        <input name="expenseId" type="hidden" value={expenseId} />
        <input name="correctsId" type="hidden" value={correcting?.id ?? ""} />

        <div className="grid gap-1.5">
          <FieldLabel htmlFor="payment-amount">Valor pago (R$)</FieldLabel>
          <div className="grid gap-2 sm:flex sm:items-center">
            <Input
              {...fieldErrorProps(state, "amountCents", "payment-error")}
              defaultValue={correcting ? centsToInput(correcting.amount_cents) : ""}
              id="payment-amount"
              inputMode="decimal"
              name="amount"
              placeholder="0,00"
              ref={amountRef}
              required
            />
            {limitCents > 0 ? (
              <Button
                className="w-full whitespace-nowrap sm:w-auto"
                onClick={() => {
                  if (amountRef.current) amountRef.current.value = centsToInput(limitCents);
                }}
                type="button"
                variant="secondary"
              >
                Pagar o restante
              </Button>
            ) : null}
          </div>
          {invalid ? <FieldMessages id="payment-error" state={state} /> : null}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <FieldLabel htmlFor="payment-date">Data do pagamento</FieldLabel>
            <Input defaultValue={today} id="payment-date" max={today} min="2000-01-01" name="paidOn" required type="date" />
          </div>
          <div className="grid gap-1.5">
            <FieldLabel htmlFor="payment-method">Forma de pagamento</FieldLabel>
            <select className="ui-input w-full min-w-0" defaultValue="" id="payment-method" name="method">
              <option value="">Não informar</option>
              {Object.entries(PAYMENT_METHODS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </div>
        </div>

        <div className="grid gap-1.5">
          <FieldLabel htmlFor="payment-description">Etapa ou descrição</FieldLabel>
          <Input id="payment-description" maxLength={200} name="description" placeholder="Ex.: Etapa 2, fundação" />
        </div>

        <details className="expense-options">
          <summary>Observação</summary>
          <div className="grid gap-1.5 pt-3">
            <FieldLabel htmlFor="payment-notes">Observação</FieldLabel>
            <textarea className="ui-input" id="payment-notes" maxLength={500} name="notes" rows={2} />
          </div>
        </details>

        {state.error && !invalid ? <FieldError id="payment-error">{state.error}</FieldError> : null}
        {state.success && !saving ? <p className="text-sm font-semibold" role="status">{state.success}</p> : null}

        <div className="grid gap-2 sm:flex">
          <Button className="w-full sm:w-auto" disabled={saving} type="submit" variant="primary">
            {saving ? "Registrando…" : correcting ? "Salvar correção" : "Registrar pagamento"}
          </Button>
          {correcting ? (
            <Button className="w-full sm:w-auto" onClick={() => router.replace(`/obras/${workId}/despesas/${expenseId}#pagamento-form`)} type="button" variant="quiet">
              Cancelar correção
            </Button>
          ) : null}
        </div>
      </form>
    </Card>
  );
}
