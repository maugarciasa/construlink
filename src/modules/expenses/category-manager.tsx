"use client";

import { startTransition, useActionState, useState } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { Button, Card, ConfirmDialog, Disclosure, FieldError, FieldLabel, Input } from "@/components/ui";
import { keepFieldsOnSubmit, useSuccessKey } from "@/modules/shared/keep-fields";
import { fieldErrorProps } from "@/modules/shared/field-errors";
import { FieldMessages } from "@/modules/shared/field-messages";
import type { ActionState } from "@/modules/shared/result";
import { deleteCategoryAction, saveCategoryAction } from "./actions";

const kinds = [
  { value: "material", label: "Material" },
  { value: "labor", label: "Mão de obra" },
  { value: "other", label: "Outros" },
] as const;

const KIND_LABELS: Record<string, string> = { material: "Material", labor: "Mão de obra", other: "Outros" };

function CategoryRow({ workId, id, name, kind, readOnly }: { workId: string; id: string; name: string; kind: string; readOnly: boolean }) {
  const [saveState, save, saving] = useActionState<ActionState, FormData>(saveCategoryAction, {});
  const [deleteState, remove, deleting] = useActionState<ActionState, FormData>(deleteCategoryAction, {});
  // Mostra só o erro da última ação; senão um erro de salvar antigo esconde o de excluir.
  const [last, setLast] = useState<"save" | "delete">("save");
  const error = last === "save" ? saveState.error : deleteState.error;
  const [editing, setEditing] = useState(false);
  const [handled, setHandled] = useState(saveState);
  if (handled !== saveState) {
    setHandled(saveState);
    if (saveState.success) setEditing(false);
  }
  // com erro ao salvar, o formulário fica à vista junto da mensagem
  const formOpen = editing || Boolean(saveState.error);
  if (readOnly) {
    return (
      <li className="flex items-center justify-between gap-2 py-2 sm:py-3">
        <span className="font-medium">{name}</span>
        <span className="text-sm text-[var(--muted)]">{KIND_LABELS[kind] ?? kind}</span>
      </li>
    );
  }
  return (
    <li className="grid gap-2 py-1.5 sm:py-2">
      {/* Com texto ampliado os botões descem para a linha de baixo em vez de vazar da tela. */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex min-w-0 flex-[1_1_7rem] flex-wrap items-baseline justify-between gap-x-2">
          <span className="min-w-0 break-words font-medium">{name}</span>
          <span className="text-sm text-[var(--muted)]">{KIND_LABELS[kind] ?? kind}</span>
        </div>
        <div className="ml-auto flex gap-2">
        <Button
          aria-expanded={formOpen}
          aria-label={`Editar categoria ${name}`}
          className="ui-button-icon"
          onClick={() => setEditing(!editing)}
          type="button"
          variant="quiet"
        >
          <Pencil aria-hidden="true" size={16} />
        </Button>
        <ConfirmDialog
          confirmLabel="Excluir categoria"
          description="O valor previsto dela no orçamento também é apagado. Categoria com despesas não pode ser excluída."
          onConfirm={() => {
            setLast("delete");
            const data = new FormData();
            data.set("workId", workId);
            data.set("categoryId", id);
            startTransition(() => remove(data));
          }}
          title={`Excluir a categoria ${name}?`}
          tone="danger"
          trigger={(open) => (
            <Button aria-label={`Excluir categoria ${name}`} className="ui-button-icon" disabled={deleting} onClick={open} type="button" variant="danger-soft">
              <Trash2 aria-hidden="true" size={16} />
            </Button>
          )}
        />
        </div>
      </div>
      {formOpen ? (
        <form action={save} className="flex flex-wrap items-center gap-2" onSubmit={(event) => { setLast("save"); keepFieldsOnSubmit(save)(event); }}>
          <input name="workId" type="hidden" value={workId} />
          <input name="id" type="hidden" value={id} />
          <Input enterKeyHint="done" aria-label={`Nome da categoria ${name}`} className="min-w-0 flex-[1_1_100%] sm:flex-[1_1_10rem]" defaultValue={name} maxLength={80} {...fieldErrorProps(saveState, "name", `category-error-${id}`)} name="name" required />
          <select aria-label={`Tipo de ${name}`} className="min-w-0 flex-[1_1_9rem] sm:flex-none" defaultValue={kind} {...fieldErrorProps(saveState, "kind", `category-error-${id}`)} name="kind">
            {kinds.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
          </select>
          <Button disabled={saving} type="submit" variant="secondary">Salvar</Button>
        </form>
      ) : null}
      <FieldMessages state={saveState} id={`category-error-${id}`} />
      {error ? <FieldError id={`category-error-${id}`}>{error}</FieldError> : null}
    </li>
  );
}

export function CategoryManager({
  workId,
  categories,
  readOnly = false,
}: {
  workId: string;
  categories: { id: string; name: string; kind: string }[];
  readOnly?: boolean;
}) {
  const [state, add, adding] = useActionState<ActionState, FormData>(saveCategoryAction, {});
  const formKey = useSuccessKey(state);
  return (
    <div className="grid gap-6">
      {readOnly ? (
        <p className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3.5 text-sm text-[var(--muted)]">
          Esta obra está arquivada. Reative a obra para criar, renomear ou excluir categorias.
        </p>
      ) : null}
      <Card>
        <ul className="divide-y divide-[var(--line)]">
          {categories.map((category) => (
            <CategoryRow key={category.id} readOnly={readOnly} workId={workId} {...category} />
          ))}
        </ul>
      </Card>
      {!readOnly ? (
        <Disclosure open={categories.length === 0} title="Nova categoria">
          <form action={add} className="grid gap-3" key={formKey} onSubmit={keepFieldsOnSubmit(add)}>
            <input name="workId" type="hidden" value={workId} />
            <div className="grid gap-1.5">
              <FieldLabel htmlFor="new-category-name">Nome</FieldLabel>
              <div className="flex flex-wrap gap-2">
                <Input
                  {...fieldErrorProps(state, "name", "new-category-error")}
                  className="min-w-0 flex-[1_1_100%] sm:flex-[1_1_10rem]"
                  id="new-category-name" maxLength={80} name="name" required />
                <select aria-label="Tipo da nova categoria" className="min-w-0 flex-[1_1_9rem] sm:flex-none" defaultValue="other" {...fieldErrorProps(state, "kind", "new-category-error")} name="kind">
                  {kinds.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
                </select>
                <Button disabled={adding} type="submit" variant="primary">Adicionar</Button>
              </div>
            </div>
            <FieldMessages state={state} id="new-category-error" />
            {state.error ? <FieldError id="new-category-error">{state.error}</FieldError> : null}
          </form>
        </Disclosure>
      ) : null}
    </div>
  );
}
