"use client";

import { useActionState } from "react";
import { Button, FieldError, FieldLabel, Input } from "@/components/ui";
import { keepFieldsOnSubmit, useSuccessKey } from "@/modules/shared/keep-fields";
import type { ActionState } from "@/modules/shared/result";
import { saveAgreementAction } from "./actions";

/** Cria um combinado ou, com `agreement`, muda o tipo e o valor. O nome é a chave que liga o combinado às despesas: não muda aqui. */
export function AgreementForm({ workId, names, agreement, onSaved }: {
  workId: string;
  names: string[];
  agreement?: { id: string; name: string; kind: string; agreed: string };
  onSaved?: () => void;
}) {
  const [state, save, pending] = useActionState<ActionState, FormData>(async (previous, formData) => {
    const result = await saveAgreementAction(previous, formData);
    if (result.success) onSaved?.();
    return result;
  }, {});
  const fieldId = (field: string) => `agreement-${field}${agreement ? `-${agreement.id}` : ""}`;
  const formKey = useSuccessKey(state);
  return (
    <form action={save} className="grid gap-3" key={formKey} onSubmit={keepFieldsOnSubmit(save)}>
      <input name="workId" type="hidden" value={workId} />
      {agreement ? <input name="name" type="hidden" value={agreement.name} /> : <div className="grid gap-1.5">
        <FieldLabel htmlFor="agreement-name">Profissional</FieldLabel>
        <Input enterKeyHint="next" autoComplete="off" id="agreement-name" list="agreement-names" maxLength={150} name="name" required />
        <datalist id="agreement-names">
          {names.map((name) => <option key={name} value={name} />)}
        </datalist>
      </div>}
      <div className="grid gap-1.5">
        <FieldLabel htmlFor={fieldId("kind")}>Tipo</FieldLabel>
        <select defaultValue={agreement?.kind ?? "empreitada"} id={fieldId("kind")} name="kind">
          <option value="diaria">Diária</option>
          <option value="empreitada">Empreitada</option>
        </select>
      </div>
      <div className="grid gap-1.5">
        <FieldLabel htmlFor={fieldId("value")}>Valor combinado (R$)</FieldLabel>
        <Input defaultValue={agreement?.agreed} enterKeyHint="next" id={fieldId("value")} inputMode="decimal" name="agreed" placeholder="0,00" required />
      </div>
      {state.error ? <FieldError id={fieldId("error")}>{state.error}</FieldError> : null}
      {state.success ? <p className="text-sm text-[var(--muted)]" role="status">{state.success}</p> : null}
      <Button disabled={pending} type="submit" variant="primary">Salvar combinado</Button>
    </form>
  );
}
