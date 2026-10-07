"use client";

import { useActionState } from "react";
import { Archive, Check, Layers, Plus, RotateCcw, Trash2 } from "lucide-react";
import {
  addClassificationAction,
  archiveClassificationAction,
  deleteClassificationAction,
  unarchiveClassificationAction,
  updateClassificationAction,
  type ActionState,
} from "./actions";
import { Button, Card, FieldLabel, Input } from "@/components/ui";

type ClassificationKind = "stage" | "category" | "environment";
type ClassificationItem = {
  id: string;
  name: string;
  domain?: string;
  status?: string;
  planned_start_on?: string | null;
  planned_end_on?: string | null;
  archived_at?: string | null;
};

const kindLabel: Record<ClassificationKind, string> = {
  stage: "etapa",
  category: "categoria",
  environment: "ambiente",
};

const newItemPlaceholder: Record<ClassificationKind, string> = {
  stage: "Ex.: Fundações, Estrutura, Pintura",
  category: "Ex.: Materiais elétricos, Esquadrias",
  environment: "Ex.: Lavabo, Hall de entrada, Suíte 3",
};

function AddItem({ workId, kind }: { workId: string; kind: ClassificationKind }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(addClassificationAction, {});
  return (
    <form action={action} className="grid gap-3 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4 sm:grid-cols-[minmax(0,1fr)_auto]">
      <input type="hidden" name="workId" value={workId} />
      <input type="hidden" name="kind" value={kind} />
      <div className="grid gap-1.5">
        <FieldLabel htmlFor={`new-${kind}`}>Adicionar {kindLabel[kind]}</FieldLabel>
        <Input
          id={`new-${kind}`}
          name="name"
          maxLength={120}
          placeholder={newItemPlaceholder[kind]}
          required
        />
      </div>
      {kind === "category" ? (
        <div className="grid gap-1.5">
          <FieldLabel htmlFor="new-category-domain">Grupo</FieldLabel>
          <select
            className="h-10 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 text-sm text-[var(--text)]"
            id="new-category-domain"
            name="domain"
            defaultValue="construction"
          >
            <option value="construction">Construção</option>
            <option value="land">Terreno</option>
            <option value="documentation">Documentação</option>
            <option value="financing">Financiamento</option>
            <option value="other">Outro</option>
          </select>
        </div>
      ) : null}
      <Button
        className="self-end rounded-xl font-bold"
        type="submit"
        disabled={pending}
        variant="primary"
        size="md"
      >
        <Plus size={16} className="mr-1" />
        {pending ? "Salvando…" : "Adicionar"}
      </Button>
      {state.error ? (
        <p className="sm:col-span-2 text-xs font-semibold text-[var(--danger)]" role="alert">
          {state.error}
        </p>
      ) : null}
    </form>
  );
}

function ClassificationRow({
  workId,
  kind,
  item,
}: {
  workId: string;
  kind: ClassificationKind;
  item: ClassificationItem;
}) {
  const [updateState, update, updating] = useActionState<ActionState, FormData>(updateClassificationAction, {});
  const [archiveState, archive, archiving] = useActionState<ActionState, FormData>(archiveClassificationAction, {});
  const [unarchiveState, unarchive, unarchiving] = useActionState<ActionState, FormData>(unarchiveClassificationAction, {});
  const [deleteState, remove, deleting] = useActionState<ActionState, FormData>(deleteClassificationAction, {});
  const archived = Boolean(item.archived_at);

  return (
    <div className="border-b border-[var(--line)] py-3.5 last:border-0">
      {archived ? (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm text-[var(--muted)]">
          <div className="flex items-center gap-2">
            <span className="line-through">{item.name}</span>
            <span className="text-xs bg-black/5 dark:bg-white/5 px-2 py-0.5 rounded-full font-medium">arquivado</span>
          </div>
          <div className="flex items-center gap-2">
            <form action={unarchive}>
              <input type="hidden" name="workId" value={workId} />
              <input type="hidden" name="id" value={item.id} />
              <input type="hidden" name="kind" value={kind} />
              <Button
                type="submit"
                variant="secondary"
                size="sm"
                disabled={unarchiving}
                className="text-xs font-medium"
              >
                <RotateCcw size={13} className="mr-1" />
                {unarchiving ? "Reativando…" : "Reativar"}
              </Button>
            </form>
            <form action={remove}>
              <input type="hidden" name="workId" value={workId} />
              <input type="hidden" name="id" value={item.id} />
              <input type="hidden" name="kind" value={kind} />
              <Button
                type="submit"
                variant="quiet"
                size="sm"
                disabled={deleting}
                className="text-xs text-[var(--danger)] hover:bg-red-50 dark:hover:bg-red-950/20"
                title={`Excluir ${kindLabel[kind]}`}
              >
                <Trash2 size={13} />
              </Button>
            </form>
          </div>
          {unarchiveState.error || deleteState.error ? (
            <p className="w-full text-xs text-[var(--danger)] mt-1" role="alert">
              {unarchiveState.error || deleteState.error}
            </p>
          ) : null}
        </div>
      ) : (
        <div className="grid gap-3">
          <form action={update} className="grid gap-3 sm:grid-cols-[minmax(10rem,1fr)_auto_auto] items-end">
            <input type="hidden" name="workId" value={workId} />
            <input type="hidden" name="id" value={item.id} />
            <input type="hidden" name="kind" value={kind} />
            <div className="grid gap-1">
              <FieldLabel htmlFor={`${kind}-${item.id}-name`}>Nome</FieldLabel>
              <Input
                id={`${kind}-${item.id}-name`}
                name="name"
                defaultValue={item.name}
                maxLength={120}
                required
              />
            </div>
            {kind === "category" ? (
              <div className="grid gap-1">
                <FieldLabel htmlFor={`${kind}-${item.id}-domain`}>Grupo</FieldLabel>
                <select
                  className="h-10 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 text-sm text-[var(--text)]"
                  id={`${kind}-${item.id}-domain`}
                  name="domain"
                  defaultValue={item.domain ?? "construction"}
                >
                  <option value="construction">Construção</option>
                  <option value="land">Terreno</option>
                  <option value="documentation">Documentação</option>
                  <option value="financing">Financiamento</option>
                  <option value="other">Outro</option>
                </select>
              </div>
            ) : null}
            {kind === "stage" ? (
              <div className="grid gap-2 sm:grid-cols-3 sm:col-span-3 lg:col-span-1">
                <div className="grid gap-1">
                  <FieldLabel htmlFor={`${kind}-${item.id}-status`}>Status</FieldLabel>
                  <select
                    className="h-10 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 text-sm text-[var(--text)]"
                    id={`${kind}-${item.id}-status`}
                    name="status"
                    defaultValue={item.status ?? "planned"}
                  >
                    <option value="planned">Planejada</option>
                    <option value="in_progress">Em andamento</option>
                    <option value="completed">Concluída</option>
                    <option value="paused">Pausada</option>
                  </select>
                </div>
                <div className="grid gap-1">
                  <FieldLabel htmlFor={`${kind}-${item.id}-start`}>Início</FieldLabel>
                  <Input
                    id={`${kind}-${item.id}-start`}
                    name="plannedStartOn"
                    type="date"
                    defaultValue={item.planned_start_on ?? ""}
                  />
                </div>
                <div className="grid gap-1">
                  <FieldLabel htmlFor={`${kind}-${item.id}-end`}>Fim</FieldLabel>
                  <Input
                    id={`${kind}-${item.id}-end`}
                    name="plannedEndOn"
                    type="date"
                    defaultValue={item.planned_end_on ?? ""}
                  />
                </div>
              </div>
            ) : null}
            <div className="flex items-center gap-2">
              <Button
                type="submit"
                disabled={updating}
                size="md"
                variant="secondary"
                className="font-medium"
              >
                <Check size={14} className="mr-1" />
                {updating ? "Salvando…" : "Salvar"}
              </Button>
            </div>
          </form>

          <div className="flex items-center justify-end gap-3 pt-1 text-xs text-[var(--muted)]">
            <form action={archive}>
              <input type="hidden" name="workId" value={workId} />
              <input type="hidden" name="id" value={item.id} />
              <input type="hidden" name="kind" value={kind} />
              <button
                className="inline-flex items-center gap-1 hover:text-[var(--text)] transition cursor-pointer"
                type="submit"
                disabled={archiving}
              >
                <Archive size={12} />
                <span>{archiving ? "Arquivando…" : `Arquivar`}</span>
              </button>
            </form>
            <span>•</span>
            <form action={remove}>
              <input type="hidden" name="workId" value={workId} />
              <input type="hidden" name="id" value={item.id} />
              <input type="hidden" name="kind" value={kind} />
              <button
                className="inline-flex items-center gap-1 hover:text-[var(--danger)] transition cursor-pointer"
                type="submit"
                disabled={deleting}
              >
                <Trash2 size={12} />
                <span>{deleting ? "Excluindo…" : "Excluir"}</span>
              </button>
            </form>
          </div>

          {updateState.error || archiveState.error || deleteState.error ? (
            <p className="text-xs font-semibold text-[var(--danger)]" role="alert">
              {updateState.error || archiveState.error || deleteState.error}
            </p>
          ) : null}
        </div>
      )}
    </div>
  );
}

export function ClassificationManager({
  workId,
  kind,
  items,
}: {
  workId: string;
  kind: ClassificationKind;
  items: ClassificationItem[];
}) {
  const active = items.filter((item) => !item.archived_at);
  const archived = items.filter((item) => item.archived_at);

  const title = kind === "stage" ? "Etapas de Obra" : kind === "category" ? "Categorias Orçamentárias" : "Ambientes Individuais";
  const subtitle =
    kind === "environment"
      ? "Cadastre novos ambientes individualmente ou edite e arquive os existentes."
      : kind === "stage"
      ? "Gerencie as etapas construtivas do cronograma físico."
      : "Gerencie as categorias de custo e apropriação financeira.";

  return (
    <Card className="shadow-xs border-[var(--line)]">
      <div className="flex items-center gap-3 border-b border-[var(--line)] pb-3.5">
        <span className="grid h-9 w-9 place-items-center rounded-xl bg-[var(--accent-soft)] text-[var(--action)]">
          <Layers size={20} />
        </span>
        <div>
          <h2 className="text-base font-bold text-[var(--text)] tracking-tight">{title}</h2>
          <p className="text-xs text-[var(--muted)]">{subtitle}</p>
        </div>
      </div>

      <div className="grid gap-4 pt-1">
        <AddItem workId={workId} kind={kind} />

        <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] px-4">
          {active.length ? (
            active.map((item) => (
              <ClassificationRow key={item.id} workId={workId} kind={kind} item={item} />
            ))
          ) : (
            <p className="py-6 text-center text-xs text-[var(--muted)]">Nenhum item ativo.</p>
          )}
        </div>

        {archived.length ? (
          <details className="text-xs group">
            <summary className="cursor-pointer font-semibold text-[var(--muted)] hover:text-[var(--text)] transition select-none">
              Itens arquivados ({archived.length})
            </summary>
            <div className="mt-2 rounded-xl border border-[var(--line)] bg-[var(--surface-soft)]/50 px-4">
              {archived.map((item) => (
                <ClassificationRow key={item.id} workId={workId} kind={kind} item={item} />
              ))}
            </div>
          </details>
        ) : null}
      </div>
    </Card>
  );
}
