"use client";

import { startTransition, useActionState } from "react";
import { Trash2 } from "lucide-react";
import { Button, ConfirmDialog, FieldError } from "@/components/ui";
import type { ActionState } from "@/modules/shared/result";
import { deleteMeasurementAction } from "./actions";

export function DeleteMeasurement({ workId, id, label }: { workId: string; id: string; label: string }) {
  const [state, remove, pending] = useActionState<ActionState, FormData>(deleteMeasurementAction, {});
  return (
    <div className="grid gap-1">
      <ConfirmDialog
        confirmLabel="Excluir medição"
        description="Só a medição sai da lista. Nenhuma despesa foi criada para ela."
        onConfirm={() => {
          const data = new FormData();
          data.set("id", id);
          data.set("workId", workId);
          startTransition(() => remove(data));
        }}
        title={`Excluir a medição de ${label}?`}
        tone="danger"
        trigger={(open) => (
          <Button aria-label={`Excluir medição de ${label}`} disabled={pending} className="ui-button-icon" onClick={open} type="button" variant="danger-soft">
            <Trash2 aria-hidden="true" size={15} />
          </Button>
        )}
      />
      {state.error ? <FieldError id={`measurement-delete-error-${id}`}>{state.error}</FieldError> : null}
    </div>
  );
}
