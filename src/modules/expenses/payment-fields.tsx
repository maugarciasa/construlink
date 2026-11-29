"use client";

import { fieldErrorProps } from "@/modules/shared/field-errors";
import type { ActionState } from "@/modules/shared/result";
import { FieldLabel, Input } from "@/components/ui";
import { installmentSummary } from "./form-helpers";

const choice =
  "flex min-h-11 min-w-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[var(--input-border)] bg-[var(--surface)] px-2 py-1.5 text-center text-xs sm:text-sm font-semibold transition-colors has-checked:border-[var(--action)] has-checked:bg-[var(--surface-soft)] has-checked:text-[var(--accent)] has-focus-visible:outline has-focus-visible:outline-[3px] has-focus-visible:outline-offset-2 has-focus-visible:outline-[var(--focus)]";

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
  canMarkPaid = true,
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
  /** Quem lança não marca despesa como paga: o dono confirma o pagamento. */
  canMarkPaid?: boolean;
}) {
  const count = Number(installments);
  const summary = Number.isInteger(count) && count >= 1 && count <= 24 ? installmentSummary(amount, count) : null;
  const later = !paid && !partial;

  return (
    <fieldset aria-invalid={Boolean(state.error && state.fieldErrors?.paid) || undefined} className="grid gap-2">
      <legend className="field-label mb-1">Pagamento</legend>
      <div className={canMarkPaid ? "grid grid-cols-1 min-[360px]:grid-cols-3 gap-1.5" : "grid grid-cols-1 min-[360px]:grid-cols-2 gap-1.5"}>
        {canMarkPaid ? (
          <label className={choice}>
            <input className="max-lg:sr-only" checked={paid && !partial} {...fieldErrorProps(state, "paid", "expense-error")} name="paid" onChange={() => { onPaidChange(true); onPartialChange(false); }} type="radio" value="1" />
            <span>Já paguei</span>
          </label>
        ) : null}
        <label className={choice}>
          <input className="max-lg:sr-only" checked={later} {...fieldErrorProps(state, "paid", "expense-error")} name="paid" onChange={() => { onPaidChange(false); onPartialChange(false); }} type="radio" value="0" />
          <span>Vou pagar depois</span>
        </label>
        <label className={choice}>
          <input className="max-lg:sr-only" checked={partial} {...fieldErrorProps(state, "paid", "expense-error")} name="paid" onChange={() => { onPaidChange(false); onPartialChange(true); }} type="radio" value="p" />
          <span>Vou pagar aos poucos</span>
        </label>
      </div>
      {canMarkPaid ? null : <p className="text-xs text-[var(--muted)]">Quem lança não marca como paga: o dono da obra confirma o pagamento.</p>}
      {partial ? <p className="text-xs text-[var(--muted)]">Lance o valor total agora e registre cada pagamento na tela da despesa.</p> : null}
      {/* Região viva sempre montada: leitores de tela anunciam quando o texto muda dentro dela. */}
      <div aria-live="polite">
        {partial && wasPaid ? (
          <p className="text-xs text-[var(--muted)]" role="note">
            Esta despesa está marcada como paga. Ao passar para pagamento aos poucos, ela volta a Pendente com o saldo integral e você registra os pagamentos depois.
          </p>
        ) : null}
      </div>
      {installmentLabel ? <p className="text-xs text-[var(--muted)]">{installmentLabel}</p> : null}
      {/* Na edição o serviço grava due_on = dueOn ?? null: reenviar o vencimento mesmo quando já pago. */}
      {paid && !partial && editing && dueOn ? <input name="dueOn" type="hidden" value={dueOn} /> : null}
      {later ? (
        <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-2 sm:gap-3 pt-1 min-w-0">
          <div className="grid gap-1 min-w-0">
            <FieldLabel htmlFor="dueOn">Vencimento</FieldLabel>
            <Input id="dueOn" {...fieldErrorProps(state, "dueOn", "expense-error")} name="dueOn" onChange={(e) => onDueOnChange(e.target.value)} required type="date" value={dueOn} />
          </div>
          {!editing ? (
            <div className="grid gap-1 min-w-0">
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
              <p aria-live="polite" className="text-xs text-[var(--muted)]" id="installments-summary">{summary ?? ""}</p>
            </div>
          ) : null}
        </div>
      ) : null}
      {partial ? (
        <div className="grid gap-1 sm:max-w-xs pt-1">
          <FieldLabel htmlFor="dueOn">Vencimento (opcional)</FieldLabel>
          <Input id="dueOn" {...fieldErrorProps(state, "dueOn", "expense-error")} name="dueOn" onChange={(e) => onDueOnChange(e.target.value)} type="date" value={dueOn} />
        </div>
      ) : null}
    </fieldset>
  );
}
