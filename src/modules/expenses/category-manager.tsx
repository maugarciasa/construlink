"use client";

import { startTransition, useActionState, useState } from "react";
import { Trash2 } from "lucide-react";
import { Button, Card, ConfirmDialog, FieldError, FieldLabel, Input } from "@/components/ui";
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
  // Salvar só aparece depois de uma alteração: em repouso a linha de ações tem só o tipo e o excluir.
  const [dirty, setDirty] = useState(false);
  const [handled, setHandled] = useState(saveState);
  if (handled !== saveState) {
    setHandled(saveState);
    if (saveState.success) setDirty(false);
  }
  if (readOnly) {
    return (
      <li className="flex items-center justify-between gap-2 py-2 sm:py-3">
        <span className="font-medium">{name}</span>
        <span className="text-sm text-[var(--muted)]">{KIND_LABELS[kind] ?? kind}</span>
      </li>
    );
  }
  return (
    <li className="grid gap-1 py-2 sm:py-3">
      {/* O Salvar escondido segue como botão padrão do form: Enter continua enviando. */}
      <form action={save} className="flex flex-wrap items-center gap-2" onChange={() => setDirty(true)} onSubmit={(event) => { setLast("save"); keepFieldsOnSubmit(save)(event); }}>
        <input name="workId" type="hidden" value={workId} />
        <input name="id" type="hidden" value={id} />
        <Input enterKeyHint="next" aria-label={`Nome da categoria ${name}`} className="min-w-0 flex-[1_1_100%] sm:flex-[1_1_10rem]" defaultValue={name} maxLength={80} {...fieldErrorProps(saveState, "name", `category-error-${id}`)} name="name" required />
        <select aria-label={`Tipo de ${name}`} className="min-w-0 flex-[1_1_9rem] sm:flex-none" defaultValue={kind} {...fieldErrorProps(saveState, "kind", `category-error-${id}`)} name="kind">
          {kinds.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
        </select>
        <Button disabled={saving} hidden={!dirty} type="submit" variant="secondary">Salvar</Button>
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
      </form>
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
        <Card>
          <form action={add} className="grid gap-3" key={formKey} onSubmit={keepFieldsOnSubmit(add)}>
            <input name="workId" type="hidden" value={workId} />
            <div className="grid gap-1.5">
              <FieldLabel htmlFor="new-category-name">Nova categoria</FieldLabel>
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
        </Card>
      ) : null}
    </div>
  );
}
