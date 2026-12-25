"use client";

import { useActionState, useRef } from "react";
import { Trash2 } from "lucide-react";
import { Button, ConfirmDialog, FieldError, FieldLabel, Input } from "@/components/ui";
import { useDraftUser } from "@/modules/expenses/draft-user";
import { clearExpenseDrafts } from "@/modules/expenses/expense-form-draft";
import { clearDrafts } from "@/modules/expenses/offline-queue";
import { clearPwaShellCache } from "@/modules/pwa/runtime";
import { deleteAccountAction, type DeleteAccountState } from "./actions";

export function DeleteAccountForm() {
  const userId = useDraftUser();
  // Cleanup runs inside the action, not in an effect: once the account is gone the server re-renders
  // the private layout, which redirects to /entrar and unmounts this form before an effect could run.
  const [state, submit, pending] = useActionState<DeleteAccountState, FormData>(async (previous, formData) => {
    const result = await deleteAccountAction(previous, formData);
    if (result.deleted) {
      // same cleanup as Sair: drafts and cached private shell do not outlive the account
      if (userId) {
        clearExpenseDrafts(userId);
        await clearDrafts(userId).catch(() => undefined);
      }
      await clearPwaShellCache().catch(() => undefined);
      // Full navigation clears cached private RSC data at an authentication boundary.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- navegação completa de propósito (router.push manteria o cache RSC privado); o destino é fixo
      window.location.assign("/entrar?conta=excluida");
    }
    return result;
  }, {});
  const formRef = useRef<HTMLFormElement>(null);

  return (
    <form action={submit} className="grid gap-3" ref={formRef}>
      <div className="grid gap-1.5">
        <FieldLabel htmlFor="delete-account-password">Senha atual</FieldLabel>
        <Input
          aria-describedby={state.error ? "delete-account-error" : undefined}
          autoComplete="current-password"
          id="delete-account-password"
          maxLength={72}
          name="password"
          required
          type="password"
        />
      </div>
      {state.error ? <FieldError id="delete-account-error">{state.error}</FieldError> : null}
      <ConfirmDialog
        confirmLabel="Excluir conta"
        description="Obras, despesas, fotos de notas e acessos de convidados serão apagados. Não dá para desfazer."
        onConfirm={() => formRef.current?.requestSubmit()}
        title="Excluir sua conta?"
        tone="danger"
        trigger={(open) => (
          <Button
            disabled={pending || state.deleted}
            onClick={(event) => (formRef.current?.reportValidity() ? open(event) : undefined)}
            type="button"
            variant="danger"
          >
            <Trash2 aria-hidden="true" size={15} />
            <span>{pending ? "Excluindo..." : "Excluir minha conta"}</span>
          </Button>
        )}
      />
    </form>
  );
}
