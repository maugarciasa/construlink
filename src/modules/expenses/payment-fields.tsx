"use client";

import { fieldErrorProps } from "@/modules/shared/field-errors";
import type { ActionState } from "@/modules/shared/result";
import { FieldLabel, Input } from "@/components/ui";
import { installmentSummary } from "./form-helpers";

const choice =
  "flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-[var(--line)] px-3 text-base font-semibold has-checked:border-[var(--action)] has-checked:text-[var(--accent)]";

/** Já paguei / Vou pagar depois. Envia `paid` ("1"/"0"), `dueOn` e, só na criação, `installments`. */
export function PaymentFields({
  state = {},
  paid,
  onPaidChange,
  dueOn,
  onDueOnChange,
  installments,
  onInstallmentsChange,
  amount,
  editing,
  installmentLabel,
}: {
  state?: ActionState;
  paid: boolean;
  onPaidChange: (paid: boolean) => void;
  dueOn: string;
  onDueOnChange: (value: string) => void;
  installments: string;
  onInstallmentsChange: (value: string) => void;
  amount: string;
  editing: boolean;
  installmentLabel?: string;
}) {
  const count = Number(installments);
  const summary = Number.isInteger(count) && count >= 1 && count <= 24 ? installmentSummary(amount, count) : null;

  return (
    <fieldset className="grid gap-3">
      <legend className="field-label mb-1.5">Pagamento</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className={choice}>
          <input checked={paid} {...fieldErrorProps(state, "paid", "expense-error")} name="paid" onChange={() => onPaidChange(true)} type="radio" value="1" />
          Já paguei
        </label>
        <label className={choice}>
          <input checked={!paid} {...fieldErrorProps(state, "paid", "expense-error")} name="paid" onChange={() => onPaidChange(false)} type="radio" value="0" />
          Vou pagar depois
        </label>
      </div>
      {installmentLabel ? <p className="text-sm text-[var(--muted)]">{installmentLabel}</p> : null}
      {/* Na edição o serviço grava due_on = dueOn ?? null: reenviar o vencimento mesmo quando já pago. */}
      {paid && editing && dueOn ? <input {...fieldErrorProps(state, "dueOn", "expense-error")} name="dueOn" type="hidden" value={dueOn} /> : null}
      {!paid ? (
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
    </fieldset>
  );
}