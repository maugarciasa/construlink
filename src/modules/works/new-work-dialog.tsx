"use client";

import { useActionState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Button, FieldError, FieldLabel, Input } from "@/components/ui";
import { keepFieldsOnSubmit } from "@/modules/shared/keep-fields";
import type { ActionState } from "@/modules/shared/result";
import { createWorkAction } from "./actions";
import { useHydrated } from "@/modules/shared/use-hydrated";

export function NewWorkDialog() {
  const hydrated = useHydrated();
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [state, action, pending] = useActionState<ActionState, FormData>(createWorkAction, {});

  useEffect(() => {
    if (state.success && state.id) {
      dialogRef.current?.close();
      router.push(`/obras/${state.id}`);
    }
  }, [state, router]);

  return (
    <>
      <Button disabled={!hydrated} onClick={() => dialogRef.current?.showModal()} ref={triggerRef} type="button" variant="primary">
        <Plus aria-hidden="true" size={18} />
        <span>Nova obra</span>
      </Button>
      <dialog
        aria-labelledby="new-work-title"
        className="app-dialog"
        onClose={() => triggerRef.current?.focus({ preventScroll: true })}
        onClick={(event) => {
          if (event.target === dialogRef.current) dialogRef.current.close();
        }}
        ref={dialogRef}
      >
        <form action={action} className="grid gap-4 p-5" onSubmit={keepFieldsOnSubmit(action)}>
          <h2 className="text-lg font-bold" id="new-work-title">Nova obra</h2>
          <div className="grid gap-1.5">
            <FieldLabel htmlFor="new-work-name">Nome da obra</FieldLabel>
            <Input enterKeyHint="next"
              aria-describedby={state.error ? "new-work-error" : undefined}
              aria-invalid={state.error ? true : undefined}
              autoFocus
              id="new-work-name" maxLength={120} name="name" required />
            {state.error ? <FieldError id="new-work-error">{state.error}</FieldError> : null}
          </div>
          <div className="flex justify-end gap-2">
            <Button onClick={() => dialogRef.current?.close()} type="button" variant="secondary">Cancelar</Button>
            <Button disabled={pending} type="submit" variant="primary">{pending ? "Criando…" : "Criar obra"}</Button>
          </div>
        </form>
      </dialog>
    </>
  );
}
