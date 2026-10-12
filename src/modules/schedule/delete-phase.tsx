"use client";

import { startTransition, useActionState } from "react";
import { Trash2 } from "lucide-react";
import { Button, ConfirmDialog, FieldError } from "@/components/ui";
import type { ActionState } from "@/modules/shared/result";
import { deletePhaseAction } from "./actions";

export function DeletePhase({ workId, id, name }: { workId: string; id: string; name: string }) {
  const [state, remove, pending] = useActionState<ActionState, FormData>(deletePhaseAction, {});
  return (
    <div className="grid shrink-0 gap-1">
      <ConfirmDialog
        confirmLabel="Excluir fase"
        description="Só a fase sai do cronograma. As despesas não mudam."
        onConfirm={() => {
          const data = new FormData();
          data.set("id", id);
          data.set("workId", workId);
          startTransition(() => remove(data));
        }}
        title={`Excluir a fase ${name}?`}
        tone="danger"
        trigger={(open) => (
          <Button aria-label={`Excluir fase ${name}`} disabled={pending} className="ui-button-icon" onClick={open} type="button" variant="danger-soft">
            <Trash2 aria-hidden="true" size={15} />
          </Button>
        )}
      />
      {state.error ? <FieldError id={`phase-delete-error-${id}`}>{state.error}</FieldError> : null}
    </div>
  );
}
