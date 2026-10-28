"use client";

import { useActionState, useEffect } from "react";
import { Check } from "lucide-react";
import { Button, FieldError } from "@/components/ui";
import { triggerHaptic } from "@/lib/haptics";
import type { ActionState } from "@/modules/shared/result";
import { markExpensePaidAction } from "./actions";

export function MarkPaidButton({ workId, expenseId, description }: { workId: string; expenseId: string; description: string }) {
  const [state, markPaid, pending] = useActionState<ActionState, FormData>(markExpensePaidAction, {});

  useEffect(() => {
    if (state.success) {
      triggerHaptic("success");
    }
  }, [state.success]);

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
