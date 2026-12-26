"use client";

import { useActionState, useRef } from "react";
import { Trash2 } from "lucide-react";
import { Button, ConfirmDialog, FieldError } from "@/components/ui";
import type { ActionState } from "@/modules/shared/result";
import { deleteExpenseAction } from "./actions";

/** Excluir despesa: só o dono vê este formulário (a página decide). */
export function DeleteExpenseForm({ workId, expenseId, holdsPurchaseItems = false }: { workId: string; expenseId: string; holdsPurchaseItems?: boolean }) {
  const [state, remove, deleting] = useActionState<ActionState, FormData>(deleteExpenseAction, {});
  const form = useRef<HTMLFormElement>(null);
  return (
    <form action={remove} className="border-t border-[var(--line)] pt-4" ref={form}>
      <input name="workId" type="hidden" value={workId} />
      <input name="expenseId" type="hidden" value={expenseId} />
      <ConfirmDialog
        confirmLabel="Excluir despesa"
        description={holdsPurchaseItems
          ? "Os produtos desta compra ficam na parcela 1 e serão apagados junto. As outras parcelas continuam. Não dá para desfazer."
          : "Não dá para desfazer."}
        onConfirm={() => form.current?.requestSubmit()}
        title="Excluir esta despesa?"
        tone="danger"
        trigger={(open) => (
          <Button disabled={deleting} onClick={open} type="button" variant="danger-soft">
            <Trash2 aria-hidden="true" size={15} />
            <span>Excluir despesa</span>
          </Button>
        )}
      />
      {state.error ? <FieldError id="expense-delete-error">{state.error}</FieldError> : null}
    </form>
  );
}
