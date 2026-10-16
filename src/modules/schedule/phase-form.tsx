"use client";

import { useActionState } from "react";
import { Button, Card, CardContent, CardHeader, FieldError, FieldLabel, Input } from "@/components/ui";
import type { ActionState } from "@/modules/shared/result";
import { keepFieldsOnSubmit, useSuccessKey } from "@/modules/shared/keep-fields";
import { savePhaseAction } from "./actions";

export function PhaseForm({ workId, names }: { workId: string; names: string[] }) {
  const [state, save, pending] = useActionState<ActionState, FormData>(savePhaseAction, {});
  const successKey = useSuccessKey(state);
  return (
    <Card>
      <CardHeader>
        <h2 className="ui-card-title">Nova fase</h2>
      </CardHeader>
      <CardContent>
        <p className="mb-3 text-sm text-[var(--muted)]">Usar o nome de uma fase que já existe atualiza as datas e o andamento dela.</p>
        <form action={save} className="grid gap-3" key={successKey} onSubmit={keepFieldsOnSubmit(save)}>
          <input name="workId" type="hidden" value={workId} />
          <div className="grid gap-1.5">
            <FieldLabel htmlFor="phase-name">Fase</FieldLabel>
            <Input autoComplete="off" enterKeyHint="next" id="phase-name" list="phase-names" maxLength={80} name="name" required />
            <datalist id="phase-names">
              {names.map((name) => <option key={name} value={name} />)}
            </datalist>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <FieldLabel htmlFor="phase-start">Início previsto</FieldLabel>
              <Input enterKeyHint="next" id="phase-start" name="plannedStart" required type="date" />
            </div>
            <div className="grid gap-1.5">
              <FieldLabel htmlFor="phase-end">Fim previsto</FieldLabel>
              <Input enterKeyHint="next" id="phase-end" name="plannedEnd" required type="date" />
            </div>
          </div>
          <div className="grid gap-1.5">
            <FieldLabel htmlFor="phase-percent">Andamento (%)</FieldLabel>
            <Input defaultValue="0" enterKeyHint="done" id="phase-percent" inputMode="numeric" max={100} min={0} name="percentDone" step={1} type="number" />
          </div>
          {state.error ? <FieldError id="phase-error">{state.error}</FieldError> : null}
          {state.success ? <p className="text-sm text-[var(--muted)]" role="status">{state.success}</p> : null}
          <Button disabled={pending} type="submit" variant="primary">Salvar fase</Button>
        </form>
      </CardContent>
    </Card>
  );
}
