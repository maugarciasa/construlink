"use client";

import { startTransition, useActionState, useEffect, useRef, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button, Card, FieldError, FieldLabel, Input, NumericText } from "@/components/ui";
import { centsToInput, formatBRL, formatDateBR } from "@/lib/format";
import { FieldMessages } from "@/modules/shared/field-messages";
import { fieldErrorProps } from "@/modules/shared/field-errors";
import type { ActionState } from "@/modules/shared/result";
import { registerPaymentAction } from "./actions";
import { offlineMessageOrThrow } from "./offline-draft";
import { PAYMENT_METHODS } from "./payment-methods";
import type { PaymentRow } from "./payment-status";

// Campo de cada erro de validação do pagamento (chave do fieldErrors -> id do input).
const PAYMENT_FIELD_IDS: Record<string, string> = {
  amountCents: "payment-amount",
  paidOn: "payment-date",
  method: "payment-method",
  description: "payment-description",
  notes: "payment-notes",
};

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
  const [state, save, saving] = useActionState<ActionState, FormData>(
    (prev, body) => registerPaymentAction(prev, body).catch((error: unknown) => ({ error: offlineMessageOrThrow(error) })),
    {},
  );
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

  // Falha: o foco volta ao primeiro campo com erro (ou ao valor, para erros gerais do pagamento).
  const handledError = useRef<ActionState | null>(null);
  useEffect(() => {
    if (!state.error || handledError.current === state) return;
    handledError.current = state;
    const firstField = Object.keys(state.fieldErrors ?? {})[0];
    const target = firstField ? document.getElementById(PAYMENT_FIELD_IDS[firstField] ?? "payment-amount") : amountRef.current;
    target?.focus();
  }, [state]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = new FormData(event.currentTarget);
    body.set("requestKey", (requestKeyRef.current ??= crypto.randomUUID()));
    startTransition(() => save(body));
  }

  const invalid = state.error && state.fieldErrors ? state.fieldErrors : undefined;
  // Erro geral do pagamento (ex.: passa do saldo) também marca o valor; o erro de outro campo não.
  const amountInvalid = Boolean(state.error) && (!invalid || Boolean(invalid.amountCents));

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
              aria-describedby={amountInvalid ? (invalid ? "payment-error-amountCents" : "payment-error") : undefined}
              aria-invalid={amountInvalid || undefined}
              defaultValue={correcting ? centsToInput(correcting.amount_cents) : ""}
              enterKeyHint="next"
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
            <Input defaultValue={today} id="payment-date" max={today} min="2000-01-01" name="paidOn" required type="date" {...fieldErrorProps(state, "paidOn", "payment-error")} />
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
          <Input enterKeyHint="send" id="payment-description" maxLength={200} name="description" placeholder="Ex.: Etapa 2, fundação" {...fieldErrorProps(state, "description", "payment-error")} />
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
