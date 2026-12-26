"use client";

import { useActionState } from "react";
import { Check } from "lucide-react";
import { Button, FieldError } from "@/components/ui";
import { triggerHaptic } from "@/lib/haptics";
import { showNotice } from "@/modules/shared/notice";
import type { ActionState } from "@/modules/shared/result";
import { markExpensePaidAction, undoExpensePaidAction } from "./actions";

export function MarkPaidButton({ workId, expenseId, description }: { workId: string; expenseId: string; description: string }) {
  const [state, markPaid, pending] = useActionState<ActionState, FormData>(async (previous, formData) => {
    const result = await markExpensePaidAction(previous, formData);
    // Here and not in an effect: this button unmounts before an effect could run.
    if (result.success) {
      triggerHaptic("success");
      showNotice({ message: `${description} marcada como paga.`, undo: () => undoExpensePaidAction(workId, expenseId) });
    }
    return result;
  }, {});

  return (
    <form action={markPaid} className="grid gap-1">
      <input name="workId" type="hidden" value={workId} />
      <input name="expenseId" type="hidden" value={expenseId} />
      <Button
        aria-label={`Marcar como paga: ${description}`}
        disabled={pending}
        onClick={() => triggerHaptic("light")}
        type="submit"
        variant="secondary"
      >
        <Check aria-hidden="true" size={16} />
        <span>{pending ? "Marcando…" : "Marcar como paga"}</span>
      </Button>
      {state.error ? <FieldError id={`mark-paid-error-${expenseId}`}>{state.error}</FieldError> : null}
    </form>
  );
}
