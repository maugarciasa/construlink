"use client";

import { useActionState, useEffect, useState } from "react";
import { Check } from "lucide-react";
import { Button, FieldError } from "@/components/ui";
import { triggerHaptic } from "@/lib/haptics";
import type { ActionState } from "@/modules/shared/result";
import { markExpensePaidAction } from "./actions";

const PAID_EVENT = "construlink:expense-paid";

/** Lives outside the list: the revalidated page removes the button (or the whole row) as soon as the expense is paid. */
export function PaidNotice() {
  const [message, setMessage] = useState("");
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const show = (event: Event) => {
      clearTimeout(timer);
      setMessage((event as CustomEvent<string>).detail);
      timer = setTimeout(() => setMessage(""), 4000);
    };
    window.addEventListener(PAID_EVENT, show);
    return () => {
      clearTimeout(timer);
      window.removeEventListener(PAID_EVENT, show);
    };
  }, []);
  return <p className="paid-notice" role="status">{message}</p>;
}

export function MarkPaidButton({ workId, expenseId, description }: { workId: string; expenseId: string; description: string }) {
  const [state, markPaid, pending] = useActionState<ActionState, FormData>(async (previous, formData) => {
    const result = await markExpensePaidAction(previous, formData);
    // Here and not in an effect: this button unmounts before an effect could run.
    if (result.success) {
      triggerHaptic("success");
      window.dispatchEvent(new CustomEvent(PAID_EVENT, { detail: `${description} marcada como paga.` }));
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
