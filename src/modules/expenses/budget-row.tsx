"use client";

import { useActionState } from "react";
import { Input } from "@/components/ui";
import type { ActionState } from "@/modules/shared/result";
import { saveBudgetItemAction } from "./actions";

export function BudgetRow({ workId, categoryId, name, planned }: { workId: string; categoryId: string; name: string; planned: string }) {
  const [state, save] = useActionState<ActionState, FormData>(saveBudgetItemAction, {});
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
      {state.error ? <p className="text-xs text-[var(--danger)]" role="alert">{state.error}</p> : null}
    </form>
  );
}
