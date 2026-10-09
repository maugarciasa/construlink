"use client";

import { useState, useTransition } from "react";
import { X } from "lucide-react";
import { Button, ConfirmDialog, FieldError } from "@/components/ui";
import { removeReceiptAction } from "./actions";

/** Notas já anexadas (edição): abrir ou remover uma. Sem <form> próprio porque fica dentro do form da despesa. */
export function ReceiptList({ workId, receipts, canRemove = true }: { workId: string; receipts: { id: string; url: string }[]; canRemove?: boolean }) {
  const [removing, startRemove] = useTransition();
  const [error, setError] = useState("");

  function remove(receiptId: string) {
    const body = new FormData();
    body.set("workId", workId);
    body.set("receiptId", receiptId);
    setError("");
    startRemove(async () => {
      const result = await removeReceiptAction({}, body);
      if (result.error) setError(result.error);
    });
  }

  if (!receipts.length) return null;
  return (
    <div className="grid gap-2">
      <ul className="grid gap-2 text-base">
        {receipts.map((receipt, index) => (
          <li className="flex min-h-11 items-center justify-between gap-2" key={receipt.id}>
            <a className="inline-flex min-h-11 items-center font-semibold text-[var(--accent)]" href={receipt.url} rel="noreferrer" target="_blank">
              Ver nota {index + 1}
            </a>
            {canRemove ? <ConfirmDialog
              confirmLabel="Remover nota"
              description="A foto será apagada. Não dá para desfazer."
              onConfirm={() => remove(receipt.id)}
              title={`Remover a nota ${index + 1}?`}
              tone="danger"
              trigger={(open) => (
                <Button aria-label={`Remover nota ${index + 1}`} disabled={removing} onClick={open} type="button" variant="quiet">
                  <X aria-hidden="true" size={16} />
                  <span>Remover</span>
                </Button>
              )}
            /> : null}
          </li>
        ))}
      </ul>
      {error ? <FieldError id="receipt-remove-error">{error}</FieldError> : null}
    </div>
  );
}
