"use client";

import { startTransition, useActionState } from "react";
import { Trash2 } from "lucide-react";
import { Button, ConfirmDialog, FieldError } from "@/components/ui";
import type { ActionState } from "@/modules/shared/result";
import { deleteDocumentAction } from "./actions";

export function DeleteDocument({ workId, id, title }: { workId: string; id: string; title: string }) {
  const [state, remove, pending] = useActionState<ActionState, FormData>(deleteDocumentAction, {});
  return (
    <div className="grid gap-1">
      <ConfirmDialog
        confirmLabel="Excluir documento"
        description="O arquivo será apagado. Não dá para desfazer."
        onConfirm={() => {
          const data = new FormData();
          data.set("id", id);
          data.set("workId", workId);
          startTransition(() => remove(data));
        }}
        title={`Excluir o documento ${title}?`}
        tone="danger"
        trigger={(open) => (
          <Button aria-label={`Excluir documento ${title}`} className="ui-button-icon" disabled={pending} onClick={open} type="button" variant="danger-soft">
            <Trash2 aria-hidden="true" size={15} />
          </Button>
        )}
      />
      {state.error ? <FieldError id={`document-delete-error-${id}`}>{state.error}</FieldError> : null}
    </div>
  );
}
