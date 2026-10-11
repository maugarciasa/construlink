"use client";

import { startTransition, useActionState, useState } from "react";
import { Copy, Trash2 } from "lucide-react";
import { Button, Card, CardContent, CardHeader, ConfirmDialog, FieldError, FieldLabel, Input } from "@/components/ui";
import { keepFieldsOnSubmit, useSuccessKey } from "@/modules/shared/keep-fields";
import type { ActionState } from "@/modules/shared/result";
import { createItemAction, deleteItemAction, registerMoveAction } from "./actions";

export function ItemForm({ workId }: { workId: string }) {
  const [state, save, pending] = useActionState<ActionState, FormData>(createItemAction, {});
  const formKey = useSuccessKey(state);
  return (
    <Card>
      <CardHeader>
        <h2 className="ui-card-title">Novo item</h2>
      </CardHeader>
      <CardContent>
        <form action={save} className="grid gap-3" key={formKey} onSubmit={keepFieldsOnSubmit(save)}>
          <input name="workId" type="hidden" value={workId} />
          <div className="grid gap-1.5">
            <FieldLabel htmlFor="stock-name">Item</FieldLabel>
            <Input autoComplete="off" id="stock-name" maxLength={100} name="name" placeholder="Cimento CP-II 50 kg" required />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <FieldLabel htmlFor="stock-unit">Unidade</FieldLabel>
              <Input autoComplete="off" defaultValue="un" id="stock-unit" maxLength={20} name="unit" required />
            </div>
            <div className="grid gap-1.5">
              <FieldLabel htmlFor="stock-min">Mínimo</FieldLabel>
              <Input aria-describedby="stock-min-hint" defaultValue="0" id="stock-min" inputMode="decimal" min={0} name="minQty" step="any" type="number" />
            </div>
          </div>
          <p className="text-xs text-[var(--muted)]" id="stock-min-hint">Abaixo do mínimo, o item entra na lista de compras.</p>
          {state.error ? <FieldError id="stock-item-error">{state.error}</FieldError> : null}
          {state.success ? <p className="text-sm text-[var(--muted)]" role="status">{state.success}</p> : null}
          <Button disabled={pending} type="submit" variant="primary">Criar item</Button>
        </form>
      </CardContent>
    </Card>
  );
}

/** Entrada ou saída de um item: o botão clicado decide o tipo do movimento. */
export function MoveForm({ workId, itemId, name, today }: { workId: string; itemId: string; name: string; today: string }) {
  const [state, save, pending] = useActionState<ActionState, FormData>(registerMoveAction, {});
  const formKey = useSuccessKey(state);
  const id = (field: string) => `stock-${field}-${itemId}`;
  return (
    <form action={save} aria-label={`Movimentar ${name}`} className="grid gap-2" key={formKey} onSubmit={keepFieldsOnSubmit(save)}>
      <input name="workId" type="hidden" value={workId} />
      <input name="itemId" type="hidden" value={itemId} />
      <div className="grid grid-cols-2 gap-2">
        <div className="grid gap-1">
          <FieldLabel htmlFor={id("qty")}>Quantidade</FieldLabel>
          <Input id={id("qty")} inputMode="decimal" min={0.001} name="qty" required step="any" type="number" />
        </div>
        <div className="grid gap-1">
          <FieldLabel htmlFor={id("date")}>Data</FieldLabel>
          <Input defaultValue={today} id={id("date")} max={today} name="movedOn" required type="date" />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Button aria-label={`Entrada de ${name}`} disabled={pending} name="kind" size="sm" type="submit" value="in">Entrada</Button>
        <Button aria-label={`Saída de ${name}`} disabled={pending} name="kind" size="sm" type="submit" value="out">Saída</Button>
      </div>
      {state.error ? <FieldError id={id("error")}>{state.error}</FieldError> : null}
      {state.success ? <p className="text-sm text-[var(--muted)]" role="status">{state.success}</p> : null}
    </form>
  );
}

export function DeleteItem({ workId, id, name }: { workId: string; id: string; name: string }) {
  const [state, remove, pending] = useActionState<ActionState, FormData>(deleteItemAction, {});
  return (
    <div className="grid gap-1">
      <ConfirmDialog
        confirmLabel="Excluir item"
        description="O item e as entradas e saídas dele saem do estoque."
        onConfirm={() => {
          const data = new FormData();
          data.set("id", id);
          data.set("workId", workId);
          startTransition(() => remove(data));
        }}
        title={`Excluir ${name} do estoque?`}
        tone="danger"
        trigger={(open) => (
          <Button aria-label={`Excluir item ${name}`} className="ui-button-icon" disabled={pending} onClick={open} type="button" variant="danger-soft">
            <Trash2 aria-hidden="true" size={15} />
          </Button>
        )}
      />
      {state.error ? <FieldError id={`stock-delete-error-${id}`}>{state.error}</FieldError> : null}
    </div>
  );
}

/** Copia a lista de compras como texto, uma linha por item ("Cimento — 5 saco"). */
export function CopyShoppingList({ text }: { text: string }) {
  const [status, setStatus] = useState("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setStatus("Lista copiada");
    } catch {
      setStatus("Não deu para copiar. Selecione a lista e copie.");
    }
  }
  return (
    <div className="grid gap-1">
      <Button className="w-full sm:w-auto sm:justify-self-start" onClick={copy} type="button" variant="secondary">
        <Copy aria-hidden="true" size={16} />
        <span>Copiar lista</span>
      </Button>
      <p aria-live="polite" className="text-sm text-[var(--muted)]" role="status">{status}</p>
    </div>
  );
}
