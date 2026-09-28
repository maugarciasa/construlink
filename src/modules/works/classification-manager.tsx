"use client";

import { useActionState } from "react";
import {
  addClassificationAction,
  archiveClassificationAction,
  updateClassificationAction,
  type ActionState,
} from "./actions";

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

const newItemLabel: Record<ClassificationKind, string> = {
  stage: "Nova etapa",
  category: "Nova categoria",
  environment: "Novo ambiente",
};

function AddItem({ workId, kind }: { workId: string; kind: ClassificationKind }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(addClassificationAction, {});
  return (
    <form action={action} className="grid gap-3 rounded border p-4 sm:grid-cols-[minmax(0,1fr)_auto]">
      <input type="hidden" name="workId" value={workId} />
      <input type="hidden" name="kind" value={kind} />
      <label className="grid gap-1" htmlFor={`new-${kind}`}>
        <span>{newItemLabel[kind]}</span>
        <input className="rounded border px-3 py-2" id={`new-${kind}`} name="name" maxLength={120} required />
      </label>
      {kind === "category" ? (
        <label className="grid gap-1" htmlFor="new-category-domain">
          <span>Grupo</span>
          <select className="rounded border px-3 py-2" id="new-category-domain" name="domain" defaultValue="construction">
            <option value="construction">Construção</option>
            <option value="land">Terreno</option>
            <option value="documentation">Documentação</option>
            <option value="financing">Financiamento</option>
            <option value="other">Outro</option>
          </select>
        </label>
      ) : null}
      <button className="self-end rounded border px-3 py-2 disabled:opacity-60" type="submit" disabled={pending}>
        {pending ? "Salvando…" : "Adicionar"}
      </button>
      {state.error ? <p className="sm:col-span-2" role="alert">{state.error}</p> : null}
    </form>
  );
}

function ClassificationRow({ workId, kind, item }: { workId: string; kind: ClassificationKind; item: ClassificationItem }) {
  const [updateState, update, updating] = useActionState<ActionState, FormData>(updateClassificationAction, {});
  const [archiveState, archive, archiving] = useActionState<ActionState, FormData>(archiveClassificationAction, {});
  const archived = Boolean(item.archived_at);

  return (
    <div className="grid gap-3 border-b py-4 last:border-0">
      {archived ? (
        <p className="text-slate-500">{item.name} — arquivado</p>
      ) : (
        <>
          <form action={update} className="grid gap-3 lg:grid-cols-[minmax(12rem,1fr)_repeat(3,minmax(9rem,auto))_auto]">
            <input type="hidden" name="workId" value={workId} />
            <input type="hidden" name="id" value={item.id} />
            <input type="hidden" name="kind" value={kind} />
            <label className="grid gap-1" htmlFor={`${kind}-${item.id}-name`}>
              <span>Nome</span>
              <input className="rounded border px-3 py-2" id={`${kind}-${item.id}-name`} name="name" defaultValue={item.name} maxLength={120} required />
            </label>
            {kind === "category" ? (
              <label className="grid gap-1" htmlFor={`${kind}-${item.id}-domain`}>
                <span>Grupo</span>
                <select className="rounded border px-3 py-2" id={`${kind}-${item.id}-domain`} name="domain" defaultValue={item.domain ?? "construction"}>
                  <option value="construction">Construção</option>
                  <option value="land">Terreno</option>
                  <option value="documentation">Documentação</option>
                  <option value="financing">Financiamento</option>
                  <option value="other">Outro</option>
                </select>
              </label>
            ) : null}
            {kind === "stage" ? (
              <>
                <label className="grid gap-1" htmlFor={`${kind}-${item.id}-status`}>
                  <span>Status</span>
                  <select className="rounded border px-3 py-2" id={`${kind}-${item.id}-status`} name="status" defaultValue={item.status ?? "planned"}>
                    <option value="planned">Planejada</option>
                    <option value="in_progress">Em andamento</option>
                    <option value="completed">Concluída</option>
                    <option value="paused">Pausada</option>
                  </select>
                </label>
                <label className="grid gap-1" htmlFor={`${kind}-${item.id}-start`}>
                  <span>Início previsto</span>
                  <input className="rounded border px-3 py-2" id={`${kind}-${item.id}-start`} name="plannedStartOn" type="date" defaultValue={item.planned_start_on ?? ""} />
                </label>
                <label className="grid gap-1" htmlFor={`${kind}-${item.id}-end`}>
                  <span>Fim previsto</span>
                  <input className="rounded border px-3 py-2" id={`${kind}-${item.id}-end`} name="plannedEndOn" type="date" defaultValue={item.planned_end_on ?? ""} />
                </label>
              </>
            ) : null}
            <button className="self-end rounded border px-3 py-2 disabled:opacity-60" type="submit" disabled={updating}>
              {updating ? "Salvando…" : "Salvar"}
            </button>
            {updateState.error ? <p className="lg:col-span-full" role="alert">{updateState.error}</p> : null}
          </form>
          <form action={archive}>
            <input type="hidden" name="workId" value={workId} />
            <input type="hidden" name="id" value={item.id} />
            <input type="hidden" name="kind" value={kind} />
            <button className="text-sm underline" type="submit" disabled={archiving}>
              {archiving ? "Arquivando…" : `Arquivar ${kindLabel[kind]}`}
            </button>
            {archiveState.error ? <span className="ml-3" role="alert">{archiveState.error}</span> : null}
          </form>
        </>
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
  return (
    <section className="grid gap-4">
      <h2 className="text-xl font-semibold">{kind === "stage" ? "Etapas" : kind === "category" ? "Categorias" : "Ambientes"}</h2>
      <AddItem workId={workId} kind={kind} />
      <div className="rounded border px-4">
        {active.length ? active.map((item) => <ClassificationRow key={item.id} workId={workId} kind={kind} item={item} />) : <p className="py-4">Nenhum item ativo.</p>}
      </div>
      {archived.length ? (
        <details>
          <summary className="cursor-pointer">Itens arquivados ({archived.length})</summary>
          <div className="px-4">{archived.map((item) => <ClassificationRow key={item.id} workId={workId} kind={kind} item={item} />)}</div>
        </details>
      ) : null}
    </section>
  );
}
