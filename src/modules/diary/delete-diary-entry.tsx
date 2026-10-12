"use client";

import { startTransition, useActionState } from "react";
import { Trash2 } from "lucide-react";
import { Button, ConfirmDialog, FieldError } from "@/components/ui";
import type { ActionState } from "@/modules/shared/result";
import { deleteDiaryEntryAction } from "./actions";

export function DeleteDiaryEntry({ workId, id, date }: { workId: string; id: string; date: string }) {
  const [state, remove, pending] = useActionState<ActionState, FormData>(deleteDiaryEntryAction, {});
  return (
    <div className="grid shrink-0 gap-1">
      <ConfirmDialog
        confirmLabel="Excluir registro"
        description="O texto e as fotos deste dia serão apagados. Não dá para desfazer."
        onConfirm={() => {
          const data = new FormData();
          data.set("id", id);
          data.set("workId", workId);
          startTransition(() => remove(data));
        }}
        title={`Excluir o registro de ${date}?`}
        tone="danger"
        trigger={(open) => (
          <Button aria-label={`Excluir registro de ${date}`} className="ui-button-icon" disabled={pending} onClick={open} type="button" variant="danger-soft">
            <Trash2 aria-hidden="true" size={15} />
          </Button>
        )}
      />
      {state.error ? <FieldError id={`diary-delete-error-${id}`}>{state.error}</FieldError> : null}
    </div>
  );
}
