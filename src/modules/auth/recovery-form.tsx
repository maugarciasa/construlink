"use client";

import { useActionState } from "react";
import { Button, FieldLabel, Input } from "@/components/ui";
import { requestPasswordRecoveryAction } from "./actions";

export function RecoveryForm() {
  const [state, formAction, pending] = useActionState(requestPasswordRecoveryAction, {});

  return (
    <form action={formAction} className="grid gap-5">
      <div className="grid gap-1.5">
        <FieldLabel htmlFor="recovery-email">E-mail cadastrado</FieldLabel>
        <Input
          autoComplete="email"
          enterKeyHint="send"
          id="recovery-email"
          name="email"
          placeholder="seu@email.com"
          required
          type="email"
        />
      </div>

      <div className="empty:absolute" role="status">
        {state.sent ? (
          <div className="rounded-xl border border-[color-mix(in_srgb,var(--success)_30%,transparent)] bg-[color-mix(in_srgb,var(--success)_10%,var(--surface))] p-3.5 text-sm font-medium text-[var(--success-text)]">
            Se o e-mail estiver cadastrado, você receberá um link com as instruções para redefinir sua senha.
          </div>
        ) : null}
      </div>

      <Button
        className="w-full mt-1"
        disabled={pending}
        size="lg"
        type="submit"
        variant="primary"
      >
        {pending ? "Enviando instruções..." : "Enviar link de recuperação"}
      </Button>
    </form>
  );
}
