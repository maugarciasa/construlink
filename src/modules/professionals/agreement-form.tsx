"use client";

import { useActionState } from "react";
import { Button, Card, CardContent, CardHeader, FieldError, FieldLabel, Input } from "@/components/ui";
import { keepFieldsOnSubmit, useSuccessKey } from "@/modules/shared/keep-fields";
import type { ActionState } from "@/modules/shared/result";
import { saveAgreementAction } from "./actions";

export function AgreementForm({ workId, names }: { workId: string; names: string[] }) {
  const [state, save, pending] = useActionState<ActionState, FormData>(saveAgreementAction, {});
  const formKey = useSuccessKey(state);
  return (
    <Card>
      <CardHeader>
        {/* h2: logo abaixo do h1 da página, depois da tabela (caption não conta como título) */}
        <h2 className="ui-card-title">Combinar valor</h2>
      </CardHeader>
      <CardContent>
        <form action={save} className="grid gap-3" key={formKey} onSubmit={keepFieldsOnSubmit(save)}>
          <input name="workId" type="hidden" value={workId} />
          <div className="grid gap-1.5">
            <FieldLabel htmlFor="agreement-name">Profissional</FieldLabel>
            <Input enterKeyHint="next" autoComplete="off" id="agreement-name" list="agreement-names" maxLength={150} name="name" required />
            <datalist id="agreement-names">
              {names.map((name) => <option key={name} value={name} />)}
            </datalist>
          </div>
          <div className="grid gap-1.5">
            <FieldLabel htmlFor="agreement-kind">Tipo</FieldLabel>
            <select defaultValue="empreitada" id="agreement-kind" name="kind">
              <option value="diaria">Diária</option>
              <option value="empreitada">Empreitada</option>
            </select>
          </div>
          <div className="grid gap-1.5">
            <FieldLabel htmlFor="agreement-value">Valor combinado (R$)</FieldLabel>
            <Input enterKeyHint="next" id="agreement-value" inputMode="decimal" name="agreed" placeholder="0,00" required />
          </div>
          {state.error ? <FieldError id="agreement-error">{state.error}</FieldError> : null}
          {state.success ? <p className="text-sm text-[var(--muted)]" role="status">{state.success}</p> : null}
          <Button disabled={pending} type="submit" variant="primary">Salvar combinado</Button>
        </form>
      </CardContent>
    </Card>
  );
}
