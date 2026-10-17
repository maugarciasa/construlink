"use client";

import { startTransition, useActionState } from "react";
import { Trash2 } from "lucide-react";
import { Button, Card, CardContent, CardHeader, ConfirmDialog, FieldError, FieldLabel, Input } from "@/components/ui";
import { keepFieldsOnSubmit, useSuccessKey } from "@/modules/shared/keep-fields";
import { FieldMessages } from "@/modules/shared/field-messages";
import { fieldErrorProps } from "@/modules/shared/field-errors";
import type { ActionState } from "@/modules/shared/result";
import { addOfferAction, chooseOfferAction, createQuoteAction, deleteQuoteAction, launchChosenOfferAction } from "./actions";

export function QuoteForm({ workId }: { workId: string }) {
  const [state, save, pending] = useActionState<ActionState, FormData>(createQuoteAction, {});
  const formKey = useSuccessKey(state);
  return (
    <Card>
      <CardHeader>
        <h2 className="ui-card-title">Nova cotação</h2>
      </CardHeader>
      <CardContent>
        <form action={save} className="grid gap-3" key={formKey} onSubmit={keepFieldsOnSubmit(save)}>
          <input name="workId" type="hidden" value={workId} />
          <div className="grid gap-1.5">
            <FieldLabel htmlFor="quote-item">Item</FieldLabel>
            <Input enterKeyHint="next" autoComplete="off" id="quote-item" maxLength={150} {...fieldErrorProps(state, "item", "quote-error")} name="item" placeholder="Cimento CP-II 50 kg" required />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <FieldLabel htmlFor="quote-quantity">Quantidade</FieldLabel>
              <Input enterKeyHint="next" defaultValue="1" id="quote-quantity" inputMode="decimal" min={0.001} {...fieldErrorProps(state, "quantity", "quote-error")} name="quantity" required step="any" type="number" />
            </div>
            <div className="grid gap-1.5">
              <FieldLabel htmlFor="quote-unit">Unidade</FieldLabel>
              <Input enterKeyHint="next" autoComplete="off" defaultValue="un" id="quote-unit" maxLength={20} {...fieldErrorProps(state, "unit", "quote-error")} name="unit" required />
            </div>
          </div>
          <FieldMessages state={state} id="quote-error" />
          {state.error ? <FieldError id="quote-error">{state.error}</FieldError> : null}
          {state.success ? <p className="text-sm text-[var(--muted)]" role="status">{state.success}</p> : null}
          <Button disabled={pending} type="submit" variant="primary">{pending ? "Criando…" : "Criar cotação"}</Button>
        </form>
      </CardContent>
    </Card>
  );
}

export function OfferForm({ workId, quoteId, item }: { workId: string; quoteId: string; item: string }) {
  const [state, save, pending] = useActionState<ActionState, FormData>(addOfferAction, {});
  const formKey = useSuccessKey(state);
  const id = (field: string) => `offer-${field}-${quoteId}`;
  return (
    <form action={save} aria-label={`Adicionar proposta para ${item}`} className="grid gap-3" key={formKey} onSubmit={keepFieldsOnSubmit(save)}>
      <input name="workId" type="hidden" value={workId} />
      <input name="quoteId" type="hidden" value={quoteId} />
      <div className="grid gap-1.5">
        <FieldLabel htmlFor={id("supplier")}>Fornecedor</FieldLabel>
        <Input enterKeyHint="next" autoComplete="off" id={id("supplier")} maxLength={150} {...fieldErrorProps(state, "supplier", id("error"))} name="supplier" required />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="grid gap-1.5">
          <FieldLabel htmlFor={id("total")}>Valor total (R$)</FieldLabel>
          <Input enterKeyHint="next" id={id("total")} inputMode="decimal" {...fieldErrorProps(state, "totalCents", id("error"))} name="total" placeholder="0,00" required />
        </div>
        <div className="grid gap-1.5">
          <FieldLabel htmlFor={id("days")}>Prazo (dias)</FieldLabel>
          <Input enterKeyHint="next" id={id("days")} inputMode="numeric" max={365} min={0} {...fieldErrorProps(state, "deliveryDays", id("error"))} name="deliveryDays" step={1} type="number" />
        </div>
      </div>
      <div className="grid gap-1.5">
        <FieldLabel htmlFor={id("note")}>Observação (opcional)</FieldLabel>
        <Input enterKeyHint="send" autoComplete="off" id={id("note")} maxLength={300} {...fieldErrorProps(state, "note", id("error"))} name="note" />
      </div>
      <FieldMessages state={state} id={id("error")} />
      {state.error ? <FieldError id={id("error")}>{state.error}</FieldError> : null}
      {state.success ? <p className="text-sm text-[var(--muted)]" role="status">{state.success}</p> : null}
      <Button disabled={pending} type="submit">{pending ? "Adicionando…" : "Adicionar proposta"}</Button>
    </form>
  );
}

export function ChooseOfferButton({ workId, offerId, supplier }: { workId: string; offerId: string; supplier: string }) {
  const [state, choose, pending] = useActionState<ActionState, FormData>(chooseOfferAction, {});
  return (
    <form action={choose} className="grid gap-1">
      <input name="workId" type="hidden" value={workId} />
      <input name="offerId" type="hidden" value={offerId} />
      <Button aria-label={`Escolher proposta de ${supplier}`} disabled={pending} type="submit">Escolher</Button>
      {state.error ? <FieldError id={`offer-choose-error-${offerId}`}>{state.error}</FieldError> : null}
    </form>
  );
}

/** Lança a proposta escolhida como despesa a pagar. */
export function LaunchForm({ workId, quoteId, item, categories, today }: {
  workId: string;
  quoteId: string;
  item: string;
  categories: { id: string; name: string }[];
  today: string;
}) {
  const [state, launch, pending] = useActionState<ActionState, FormData>(launchChosenOfferAction, {});
  const id = (field: string) => `launch-${field}-${quoteId}`;
  return (
    <form action={launch} aria-label={`Lançar ${item} como despesa`} className="grid gap-3" onSubmit={keepFieldsOnSubmit(launch)}>
      <input name="workId" type="hidden" value={workId} />
      <input name="quoteId" type="hidden" value={quoteId} />
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <FieldLabel htmlFor={id("category")}>Categoria</FieldLabel>
          <select defaultValue={categories[0]?.id} id={id("category")} {...fieldErrorProps(state, "categoryId", id("error"))} name="categoryId" required>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
        <div className="grid gap-1.5">
          <FieldLabel htmlFor={id("due")}>Vencimento</FieldLabel>
          <Input defaultValue={today} id={id("due")} {...fieldErrorProps(state, "dueOn", id("error"))} name="dueOn" required type="date" />
        </div>
      </div>
      <FieldMessages state={state} id={id("error")} />
      {state.error ? <FieldError id={id("error")}>{state.error}</FieldError> : null}
      <Button disabled={pending} type="submit" variant="primary">{pending ? "Lançando…" : "Lançar como despesa"}</Button>
    </form>
  );
}

export function DeleteQuote({ workId, id, item }: { workId: string; id: string; item: string }) {
  const [state, remove, pending] = useActionState<ActionState, FormData>(deleteQuoteAction, {});
  return (
    <div className="grid gap-1">
      <ConfirmDialog
        confirmLabel="Excluir cotação"
        description="A cotação e as propostas saem da lista. Uma despesa já lançada continua."
        onConfirm={() => {
          const data = new FormData();
          data.set("id", id);
          data.set("workId", workId);
          startTransition(() => remove(data));
        }}
        title={`Excluir a cotação de ${item}?`}
        tone="danger"
        trigger={(open) => (
          <Button aria-label={`Excluir cotação de ${item}`} className="ui-button-icon" disabled={pending} onClick={open} type="button" variant="danger-soft">
            <Trash2 aria-hidden="true" size={15} />
          </Button>
        )}
      />
      {state.error ? <FieldError id={`quote-delete-error-${id}`}>{state.error}</FieldError> : null}
    </div>
  );
}