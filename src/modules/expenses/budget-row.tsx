"use client";

import { useActionState, useEffect, useState } from "react";
import { Check } from "lucide-react";
import { Input } from "@/components/ui";
import type { ActionState } from "@/modules/shared/result";
import { saveBudgetItemAction } from "./actions";

export function BudgetRow({ workId, categoryId, name, planned }: { workId: string; categoryId: string; name: string; planned: string }) {
  const [state, save, pending] = useActionState<ActionState, FormData>(saveBudgetItemAction, {});
  const [savedState, setSavedState] = useState<ActionState | null>(null);
  const showSaved = state.success !== undefined && savedState !== state;

  useEffect(() => {
    if (state.success === undefined) return;
    const timer = setTimeout(() => setSavedState(state), 2000);
    return () => clearTimeout(timer);
  }, [state]);

  return (
    <form action={save} className="grid gap-1">
      <input name="workId" type="hidden" value={workId} />
      <input name="categoryId" type="hidden" value={categoryId} />
      <Input
        aria-label={`Valor previsto de ${name}`}
        defaultValue={planned}
        inputMode="decimal"
        name="planned"
        onBlur={(event) => {
          if (event.currentTarget.value !== planned) event.currentTarget.form?.requestSubmit();
        }}
        placeholder="0,00"
      />
      {pending ? (
        <p className="text-xs text-[var(--muted)]" role="status">Salvando…</p>
      ) : showSaved ? (
        <p className="flex items-center gap-1 text-xs text-[var(--muted)]" role="status">
          <Check aria-hidden="true" size={14} />
          <span>Salvo</span>
        </p>
      ) : null}
      {state.error ? <p className="text-xs text-[var(--danger-text)]" role="alert">{state.error}</p> : null}
    </form>
  );
}
