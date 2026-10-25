"use client";

import { useActionState, useRef } from "react";
import { Button, ConfirmDialog, FieldError } from "@/components/ui";
import type { ActionState } from "@/modules/shared/result";
import { reversePaymentAction } from "./actions";

/** Estorno pede confirmação. O formulário só existe para o dono (a página decide). */
export function ReversePaymentButton({ workId, paymentId, label }: { workId: string; paymentId: string; label: string }) {
  const [state, reverse, pending] = useActionState<ActionState, FormData>(reversePaymentAction, {});
  const form = useRef<HTMLFormElement>(null);
  return (
    <form action={reverse} className="grid gap-1" ref={form}>
      <input name="workId" type="hidden" value={workId} />
      <input name="paymentId" type="hidden" value={paymentId} />
      <ConfirmDialog
        confirmLabel="Estornar pagamento"
        description="O valor volta para o saldo devedor. O lançamento continua no histórico, marcado como estornado."
        onConfirm={() => form.current?.requestSubmit()}
        title="Estornar este pagamento?"
        tone="danger"
        trigger={(open) => (
          <Button aria-label={label} disabled={pending} onClick={open} type="button" variant="danger-soft">
            {pending ? "Estornando…" : "Estornar"}
          </Button>
        )}
      />
      {state.error ? <FieldError id={`reverse-error-${paymentId}`}>{state.error}</FieldError> : null}
    </form>
  );
}
