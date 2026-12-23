"use client";

import { useActionState } from "react";
import { Button, FieldError, FieldLabel, Input } from "@/components/ui";
import { keepFieldsOnSubmit, useSuccessKey } from "@/modules/shared/keep-fields";
import { FieldMessages } from "@/modules/shared/field-messages";
import { fieldErrorProps } from "@/modules/shared/field-errors";
import type { ActionState } from "@/modules/shared/result";
import { createMeasurementAction, releaseMeasurementAction } from "./actions";

/** Nova medição de um combinado: o percentual é o acumulado do serviço, sempre maior que o anterior. */
export function MeasurementForm({ workId, agreementId, name, lastPct, today }: { workId: string; agreementId: string; name: string; lastPct: number; today: string }) {
  const [state, save, pending] = useActionState<ActionState, FormData>(createMeasurementAction, {});
  const formKey = useSuccessKey(state);
  const id = (field: string) => `measurement-${field}-${agreementId}`;
  return (
    <form action={save} aria-label={`Nova medição de ${name}`} className="grid gap-3" key={formKey} onSubmit={keepFieldsOnSubmit(save)}>
      <input name="workId" type="hidden" value={workId} />
      <input name="agreementId" type="hidden" value={agreementId} />
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <FieldLabel htmlFor={id("pct")}>Andamento acumulado (%)</FieldLabel>
          <Input enterKeyHint="next" id={id("pct")} inputMode="numeric" max={100} min={lastPct + 1} {...fieldErrorProps(state, "percentCumulative", id("error"))} name="percentCumulative" required step={1} type="number" />
        </div>
        <div className="grid gap-1.5">
          <FieldLabel htmlFor={id("date")}>Data</FieldLabel>
          <Input defaultValue={today} id={id("date")} max={today} {...fieldErrorProps(state, "measuredOn", id("error"))} name="measuredOn" required type="date" />
        </div>
      </div>
      <div className="grid gap-1.5">
        <FieldLabel htmlFor={id("note")}>Observação (opcional)</FieldLabel>
        <textarea autoComplete="off" className="ui-input" id={id("note")} maxLength={500} {...fieldErrorProps(state, "note", id("error"))} name="note" rows={2} />
      </div>
      <FieldMessages state={state} id={id("error")} />
      {state.error ? <FieldError id={id("error")}>{state.error}</FieldError> : null}
      {state.success ? <p className="text-sm text-[var(--muted)]" role="status">{state.success}</p> : null}
      <Button disabled={pending} type="submit" variant="primary">{pending ? "Registrando…" : "Registrar medição"}</Button>
    </form>
  );
}

/** Libera o pagamento da medição: vira uma despesa a pagar na categoria de mão de obra escolhida. */
export function ReleaseForm({ workId, measurementId, label, categories, today }: {
  workId: string;
  measurementId: string;
  label: string;
  categories: { id: string; name: string }[];
  today: string;
}) {
  const [state, release, pending] = useActionState<ActionState, FormData>(releaseMeasurementAction, {});
  const id = (field: string) => `release-${field}-${measurementId}`;
  return (
    <form action={release} aria-label={`Liberar pagamento da medição de ${label}`} className="grid gap-2" onSubmit={keepFieldsOnSubmit(release)}>
      <input name="workId" type="hidden" value={workId} />
      <input name="measurementId" type="hidden" value={measurementId} />
      <div className="grid gap-2 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <FieldLabel htmlFor={id("category")}>Categoria</FieldLabel>
          <select defaultValue={categories[0]?.id} id={id("category")} {...fieldErrorProps(state, "categoryId", id("error"))} name="categoryId" required>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
        <div className="grid gap-1.5">
          <FieldLabel htmlFor={id("due")}>Vencimento</FieldLabel>
          <Input defaultValue={today} id={id("due")} {...fieldErrorProps(state, "dueOn", id("error"))} name="dueOn" required type="date" />
        </div>
      </div>
      <FieldMessages state={state} id={id("error")} />
      {state.error ? <FieldError id={id("error")}>{state.error}</FieldError> : null}
      <Button disabled={pending} size="sm" type="submit" variant="primary">{pending ? "Liberando…" : "Liberar pagamento"}</Button>
    </form>
  );
}