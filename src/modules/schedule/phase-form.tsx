"use client";

import { useActionState } from "react";
import { Button, FieldError, FieldLabel, Input } from "@/components/ui";
import type { ActionState } from "@/modules/shared/result";
import { keepFieldsOnSubmit, useSuccessKey } from "@/modules/shared/keep-fields";
import { savePhaseAction } from "./actions";
import type { Phase } from "./service";

/** Cria uma fase ou, com `phase`, edita a que já existe. */
export function PhaseForm({ workId, phase, onSaved }: { workId: string; phase?: Phase; onSaved?: () => void }) {
  const [state, save, pending] = useActionState<ActionState, FormData>(async (previous, formData) => {
    const result = await savePhaseAction(previous, formData);
    if (result.success) onSaved?.();
    return result;
  }, {});
  const successKey = useSuccessKey(state);
  const id = (field: string) => `phase-${field}${phase ? `-${phase.id}` : ""}`;
  return (
    <form action={save} className="grid gap-3" key={successKey} onSubmit={keepFieldsOnSubmit(save)}>
      <input name="workId" type="hidden" value={workId} />
      {phase ? <input name="id" type="hidden" value={phase.id} /> : null}
      <div className="grid gap-1.5">
        <FieldLabel htmlFor={id("name")}>Fase</FieldLabel>
        <Input autoComplete="off" defaultValue={phase?.name} enterKeyHint="next" id={id("name")} maxLength={80} name="name" required />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <FieldLabel htmlFor={id("start")}>Início previsto</FieldLabel>
          <Input defaultValue={phase?.plannedStart} enterKeyHint="next" id={id("start")} name="plannedStart" required type="date" />
        </div>
        <div className="grid gap-1.5">
          <FieldLabel htmlFor={id("end")}>Fim previsto</FieldLabel>
          <Input defaultValue={phase?.plannedEnd} enterKeyHint="next" id={id("end")} name="plannedEnd" required type="date" />
        </div>
      </div>
      <div className="grid gap-1.5">
        <FieldLabel htmlFor={id("percent")}>Andamento (%)</FieldLabel>
        <Input defaultValue={phase?.percentDone ?? 0} enterKeyHint="done" id={id("percent")} inputMode="numeric" max={100} min={0} name="percentDone" step={1} type="number" />
      </div>
      {state.error ? <FieldError id={id("error")}>{state.error}</FieldError> : null}
      {state.success ? <p className="text-sm text-[var(--muted)]" role="status">{state.success}</p> : null}
      <Button disabled={pending} type="submit" variant="primary">Salvar fase</Button>
    </form>
  );
}
