"use client";

import { fieldErrorProps } from "@/modules/shared/field-errors";
import type { ActionState } from "@/modules/shared/result";
import { FieldLabel, Input } from "@/components/ui";
import { installmentSummary } from "./form-helpers";

const choice =
  "flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 text-center text-sm font-semibold transition-colors has-checked:border-[var(--action)] has-checked:bg-[var(--surface-soft)] has-checked:text-[var(--accent)]";

/**
 * Já paguei / Vou pagar depois / Vou pagar aos poucos. Envia `paid` ("1", "0" ou "p"), `dueOn`
 * e, só na criação e fora do modo parcial, `installments`.
 */
export function PaymentFields({
  state = {},
  paid,
  onPaidChange,
  partial,
  onPartialChange,
  dueOn,
  onDueOnChange,
  installments,
  onInstallmentsChange,
  amount,
  editing,
  installmentLabel,
  wasPaid = false,
}: {
  state?: ActionState;
  paid: boolean;
  onPaidChange: (paid: boolean) => void;
  partial: boolean;
  onPartialChange: (partial: boolean) => void;
  dueOn: string;
  onDueOnChange: (value: string) => void;
  installments: string;
  onInstallmentsChange: (value: string) => void;
  amount: string;
  editing: boolean;
  installmentLabel?: string;
  /** Edição de despesa já paga (não parcial): passar para parcial zera o pago. */
  wasPaid?: boolean;
}) {
  const count = Number(installments);
  const summary = Number.isInteger(count) && count >= 1 && count <= 24 ? installmentSummary(amount, count) : null;
  const later = !paid && !partial;

  return (
    <fieldset className="grid gap-3">
      <legend className="field-label mb-1.5">Pagamento</legend>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <label className={choice}>
          <input checked={paid && !partial} {...fieldErrorProps(state, "paid", "expense-error")} name="paid" onChange={() => { onPaidChange(true); onPartialChange(false); }} type="radio" value="1" />
          <span>Já paguei</span>
        </label>
        <label className={choice}>
          <input checked={later} {...fieldErrorProps(state, "paid", "expense-error")} name="paid" onChange={() => { onPaidChange(false); onPartialChange(false); }} type="radio" value="0" />
          <span>Vou pagar depois</span>
        </label>
        <label className={choice}>
          <input checked={partial} {...fieldErrorProps(state, "paid", "expense-error")} name="paid" onChange={() => { onPaidChange(false); onPartialChange(true); }} type="radio" value="p" />
          <span>Vou pagar aos poucos</span>
        </label>
      </div>
      {partial ? <p className="text-sm text-[var(--muted)]">Lance o valor total agora e registre cada pagamento na tela da despesa.</p> : null}
      {/* Região viva sempre montada: leitores de tela anunciam quando o texto muda dentro dela. */}
      <div aria-live="polite">
        {partial && wasPaid ? (
          <p className="text-sm text-[var(--muted)]" role="note">
            Esta despesa está marcada como paga. Ao passar para pagamento aos poucos, ela volta a Pendente com o saldo integral e você registra os pagamentos depois.
          </p>
        ) : null}
      </div>
      {installmentLabel ? <p className="text-sm text-[var(--muted)]">{installmentLabel}</p> : null}
      {/* Na edição o serviço grava due_on = dueOn ?? null: reenviar o vencimento mesmo quando já pago. */}
      {paid && !partial && editing && dueOn ? <input {...fieldErrorProps(state, "dueOn", "expense-error")} name="dueOn" type="hidden" value={dueOn} /> : null}
      {later ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <FieldLabel htmlFor="dueOn">Vencimento</FieldLabel>
            <Input id="dueOn" {...fieldErrorProps(state, "dueOn", "expense-error")} name="dueOn" onChange={(e) => onDueOnChange(e.target.value)} required type="date" value={dueOn} />
          </div>
          {!editing ? (
            <div className="grid gap-1.5">
              <FieldLabel htmlFor="installments">Parcelas</FieldLabel>
              <Input
                {...fieldErrorProps(state, "installments", "expense-error", "installments-summary")}
                id="installments"
                inputMode="numeric"
                max={24}
                min={1}
                name="installments"
                onChange={(e) => onInstallmentsChange(e.target.value)}
                required
                type="number"
                value={installments}
              />
              <p aria-live="polite" className="text-sm text-[var(--muted)]" id="installments-summary">{summary ?? ""}</p>
            </div>
          ) : null}
        </div>
      ) : null}
      {partial ? (
        <div className="grid gap-1.5 sm:max-w-xs">
          <FieldLabel htmlFor="dueOn">Vencimento (opcional)</FieldLabel>
          <Input id="dueOn" {...fieldErrorProps(state, "dueOn", "expense-error")} name="dueOn" onChange={(e) => onDueOnChange(e.target.value)} type="date" value={dueOn} />
        </div>
      ) : null}
    </fieldset>
  );
}
