"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { Check } from "lucide-react";
import { Input } from "@/components/ui";
import type { ActionState } from "@/modules/shared/result";
import { keepFieldsOnSubmit } from "@/modules/shared/keep-fields";
import { saveBudgetItemAction } from "./actions";

export function BudgetRow({ workId, categoryId, name, planned }: { workId: string; categoryId: string; name: string; planned: string }) {
  const [state, save, pending] = useActionState<ActionState, FormData>(saveBudgetItemAction, {});
  const [savedState, setSavedState] = useState<ActionState | null>(null);
  const showSaved = state.success !== undefined && savedState !== state;
  // Last value sent (Enter or blur): blur after Enter must not resubmit the same value.
  const lastSubmitted = useRef(planned);
  const keepFields = keepFieldsOnSubmit(save);

  useEffect(() => {
    if (state.success === undefined) return;
    const timer = setTimeout(() => setSavedState(state), 2000);
    return () => clearTimeout(timer);
  }, [state]);

  return (
    <form
      action={save}
      className="grid gap-1"
      onSubmit={(event) => {
        lastSubmitted.current = String(new FormData(event.currentTarget).get("planned") ?? "");
        keepFields(event);
      }}
    >
      <input name="workId" type="hidden" value={workId} />
      <input name="categoryId" type="hidden" value={categoryId} />
      <div className="expense-amount">
        <span aria-hidden="true">R$</span>
        <Input
          aria-label={`Valor previsto de ${name}`}
          defaultValue={planned}
          enterKeyHint="done"
          inputMode="decimal"
          name="planned"
          onBlur={(event) => {
            if (event.currentTarget.value !== lastSubmitted.current) event.currentTarget.form?.requestSubmit();
          }}
          placeholder="0,00"
        />
      </div>
      {/* Always mounted so screen readers announce the text change; absolute while empty so the grid adds no gap. */}
      <p className="flex items-center gap-1 text-sm text-[var(--muted)] empty:absolute" role="status">
        {pending ? "Salvando…" : showSaved ? (
          <>
            <Check aria-hidden="true" size={14} />
            <span>Salvo</span>
          </>
        ) : null}
      </p>
      {state.error ? <p className="text-sm text-[var(--danger-text)]" role="alert">{state.error}</p> : null}
    </form>
  );
}
