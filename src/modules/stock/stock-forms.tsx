"use client";

import { startTransition, useActionState, useState } from "react";
import { Copy, Trash2 } from "lucide-react";
import { Button, Card, CardContent, CardHeader, ConfirmDialog, FieldError, FieldLabel, Input } from "@/components/ui";
import { keepFieldsOnSubmit, useSuccessKey } from "@/modules/shared/keep-fields";
import type { ActionState } from "@/modules/shared/result";
import { createItemAction, deleteItemAction, registerMoveAction, updateItemAction } from "./actions";

export interface EditableItem { id: string; name: string; unit: string; minQty: number }

/** Cria um item ou, com `item`, edita nome, unidade e mínimo dele. */
export function ItemForm({ workId, item }: { workId: string; item?: EditableItem }) {
  const [state, save, pending] = useActionState<ActionState, FormData>(item ? updateItemAction : createItemAction, {});
  const formKey = useSuccessKey(state);
  const id = (field: string) => `stock-${field}${item ? `-${item.id}` : ""}`;
  const fields = (
    <form action={save} className="grid gap-3" key={item ? undefined : formKey} onSubmit={keepFieldsOnSubmit(save)}>
      <input name="workId" type="hidden" value={workId} />
      {item ? <input name="itemId" type="hidden" value={item.id} /> : null}
      <div className="grid gap-1.5">
        <FieldLabel htmlFor={id("name")}>Item</FieldLabel>
        <Input enterKeyHint="next" autoComplete="off" defaultValue={item?.name} id={id("name")} maxLength={100} name="name" placeholder="Cimento CP-II 50 kg" required />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="grid min-w-0 gap-1.5">
          <FieldLabel htmlFor={id("unit")}>Unidade</FieldLabel>
          <Input enterKeyHint="next" autoComplete="off" className="w-full min-w-0" defaultValue={item?.unit ?? "un"} id={id("unit")} maxLength={20} name="unit" required size={1} />
        </div>
        <div className="grid min-w-0 gap-1.5">
          <FieldLabel htmlFor={id("min")}>Mínimo</FieldLabel>
          <Input enterKeyHint="next" aria-describedby={id("min-hint")} className="w-full min-w-0" defaultValue={item?.minQty ?? 0} id={id("min")} inputMode="decimal" name="minQty" size={1} />
        </div>
      </div>
      <p className="text-sm text-[var(--muted)]" id={id("min-hint")}>Abaixo do mínimo, o item entra na lista de compras.</p>
      {state.error ? <FieldError id={id("item-error")}>{state.error}</FieldError> : null}
      {state.success ? <p className="text-sm text-[var(--muted)]" role="status">{state.success}</p> : null}
      <Button disabled={pending} type="submit" variant="primary">{pending ? (item ? "Salvando…" : "Criando…") : item ? "Salvar item" : "Criar item"}</Button>
    </form>
  );
  if (item) return fields;
  return (
    <Card>
      <CardHeader>
        <h2 className="ui-card-title">Novo item</h2>
      </CardHeader>
      <CardContent>{fields}</CardContent>
    </Card>
  );
}

/** Entrada ou saída de um item: o botão clicado decide o tipo do movimento. */
export function MoveForm({ workId, itemId, name, today, expenses }: { workId: string; itemId: string; name: string; today: string; expenses: { id: string; label: string }[] }) {
  const [state, save, pending] = useActionState<ActionState, FormData>(registerMoveAction, {});
  const formKey = useSuccessKey(state);
  const id = (field: string) => `stock-${field}-${itemId}`;
  return (
    <form action={save} aria-label={`Movimentar ${name}`} className="grid gap-2" key={formKey} onSubmit={keepFieldsOnSubmit(save)}>
      <input name="workId" type="hidden" value={workId} />
      <input name="itemId" type="hidden" value={itemId} />
      <div className="grid gap-2 sm:grid-cols-2">
        <div className="grid min-w-0 gap-1">
          <FieldLabel htmlFor={id("qty")}>Quantidade</FieldLabel>
          <Input enterKeyHint="next" className="w-full min-w-0" id={id("qty")} inputMode="decimal" name="qty" placeholder="1" required size={1} />
        </div>
        <div className="grid min-w-0 gap-1">
          <FieldLabel htmlFor={id("date")}>Data</FieldLabel>
          <Input defaultValue={today} id={id("date")} max={today} name="movedOn" required type="date" />
        </div>
      </div>
      {expenses.length ? (
        <div className="grid gap-1">
          <FieldLabel htmlFor={id("expense")}>Despesa (opcional)</FieldLabel>
          <select className="min-w-0" defaultValue="" id={id("expense")} name="expenseId">
            <option value="">Sem despesa</option>
            {expenses.map((e) => <option key={e.id} value={e.id}>{e.label}</option>)}
          </select>
        </div>
      ) : null}
      <div className="grid grid-cols-2 gap-2">
        <Button aria-label={`Entrada de ${name}`} disabled={pending} name="kind" type="submit" value="in">Entrada</Button>
        <Button aria-label={`Saída de ${name}`} disabled={pending} name="kind" type="submit" value="out">Saída</Button>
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
