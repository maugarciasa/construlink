"use client";

import { startTransition, useActionState } from "react";
import { Trash2 } from "lucide-react";
import { Button, ConfirmDialog, FieldError } from "@/components/ui";
import type { ActionState } from "@/modules/shared/result";
import { deleteAgreementAction } from "./actions";

export function DeleteAgreement({ workId, id, name }: { workId: string; id: string; name: string }) {
  const [state, remove, pending] = useActionState<ActionState, FormData>(deleteAgreementAction, {});
  return (
    <div className="grid gap-1">
      <ConfirmDialog
        confirmLabel="Excluir combinado"
        description="As despesas não mudam. Só o valor combinado deixa de aparecer."
        onConfirm={() => {
          const data = new FormData();
          data.set("id", id);
          data.set("workId", workId);
          startTransition(() => remove(data));
        }}
        title={`Excluir combinado de ${name}?`}
        tone="danger"
        trigger={(open) => (
          <Button aria-label={`Excluir combinado de ${name}`} disabled={pending} className="ui-button-icon" onClick={open} type="button" variant="danger-soft">
            <Trash2 aria-hidden="true" size={15} />
          </Button>
        )}
      />
      {state.error ? <FieldError id={`agreement-delete-error-${id}`}>{state.error}</FieldError> : null}
    </div>
  );
}
