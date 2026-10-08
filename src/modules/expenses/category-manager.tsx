"use client";

import { useActionState } from "react";
import { Trash2 } from "lucide-react";
import { Button, Card, FieldError, FieldLabel, Input } from "@/components/ui";
import type { ActionState } from "@/modules/shared/result";
import { deleteCategoryAction, saveCategoryAction } from "./actions";

const kinds = [
  { value: "material", label: "Material" },
  { value: "labor", label: "Mão de obra" },
  { value: "other", label: "Outros" },
] as const;

function CategoryRow({ workId, id, name, kind }: { workId: string; id: string; name: string; kind: string }) {
  const [saveState, save, saving] = useActionState<ActionState, FormData>(saveCategoryAction, {});
  const [deleteState, remove, deleting] = useActionState<ActionState, FormData>(deleteCategoryAction, {});
  const error = saveState.error ?? deleteState.error;
  return (
    <li className="grid gap-1 !rounded-none !bg-transparent py-3">
      <div className="flex flex-wrap items-end gap-2">
        <form action={save} className="flex flex-1 flex-wrap gap-2">
          <input name="workId" type="hidden" value={workId} />
          <input name="id" type="hidden" value={id} />
          <Input aria-label={`Nome da categoria ${name}`} className="min-w-0 flex-[1_1_10rem]" defaultValue={name} maxLength={80} name="name" required />
          <select aria-label={`Tipo de ${name}`} defaultValue={kind} name="kind">
            {kinds.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
          </select>
          <Button disabled={saving} type="submit" variant="secondary">Salvar</Button>
        </form>
        <form action={remove}>
          <input name="workId" type="hidden" value={workId} />
          <input name="categoryId" type="hidden" value={id} />
          <Button aria-label={`Excluir categoria ${name}`} disabled={deleting} type="submit" variant="danger">
            <Trash2 aria-hidden="true" size={15} />
          </Button>
        </form>
      </div>
      {error ? <FieldError id={`category-error-${id}`}>{error}</FieldError> : null}
    </li>
  );
}

export function CategoryManager({ workId, categories }: { workId: string; categories: { id: string; name: string; kind: string }[] }) {
  const [state, add, adding] = useActionState<ActionState, FormData>(saveCategoryAction, {});
  return (
    <div className="grid gap-6">
      <Card>
        <ul className="divide-y divide-[var(--line)]">
          {categories.map((category) => (
            <CategoryRow key={category.id} workId={workId} {...category} />
          ))}
        </ul>
      </Card>
      <Card>
        <form action={add} className="grid gap-3" key={state.id ?? "new"}>
          <input name="workId" type="hidden" value={workId} />
          <div className="grid gap-1.5">
            <FieldLabel htmlFor="new-category-name">Nova categoria</FieldLabel>
            <div className="flex flex-wrap gap-2">
              <Input className="min-w-0 flex-[1_1_10rem]" id="new-category-name" maxLength={80} name="name" required />
              <select aria-label="Tipo da nova categoria" defaultValue="other" name="kind">
                {kinds.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
              </select>
              <Button disabled={adding} type="submit" variant="primary">Adicionar</Button>
            </div>
          </div>
          {state.error ? <FieldError id="new-category-error">{state.error}</FieldError> : null}
        </form>
      </Card>
    </div>
  );
}
