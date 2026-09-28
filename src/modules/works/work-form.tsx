"use client";

import { useActionState } from "react";
import { createWorkAction, updateWorkAction } from "./actions";
import { featureLabels, initialEnvironmentNames, initialFeatures, type WorkFeature } from "./defaults";
import type { ActionState } from "./actions";

export interface WorkFormValues {
  id?: string;
  version?: number;
  name?: string;
  buildingType?: string;
  lotWidthM?: string;
  lotLengthM?: string;
  features?: Partial<Record<WorkFeature, boolean>>;
  environmentNames?: string[];
}

export function WorkForm({ work, submissionKey }: { work?: WorkFormValues; submissionKey?: string }) {
  const action = work ? updateWorkAction : createWorkAction;
  const [state, formAction, pending] = useActionState<ActionState, FormData>(action, {});

  return (
    <form action={formAction} className="grid gap-6">
      <input type="hidden" name="workId" value={work?.id ?? submissionKey ?? ""} />
      {work?.version ? <input type="hidden" name="expectedVersion" value={work.version} /> : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="grid gap-1 sm:col-span-2" htmlFor="work-name">
          <span>Nome da obra</span>
          <input className="rounded border px-3 py-2" id="work-name" name="name" defaultValue={work?.name ?? ""} maxLength={120} required />
        </label>
        <label className="grid gap-1 sm:col-span-2" htmlFor="building-type">
          <span>Tipo de residência</span>
          <input className="rounded border px-3 py-2" id="building-type" name="buildingType" defaultValue={work?.buildingType ?? "Residência térrea"} maxLength={80} required />
        </label>
        <label className="grid gap-1" htmlFor="lot-width">
          <span>Largura do terreno (m)</span>
          <input className="rounded border px-3 py-2" id="lot-width" name="lotWidthM" type="number" min="0.01" max="1000" step="0.01" defaultValue={work?.lotWidthM ?? "10"} required />
        </label>
        <label className="grid gap-1" htmlFor="lot-length">
          <span>Comprimento do terreno (m)</span>
          <input className="rounded border px-3 py-2" id="lot-length" name="lotLengthM" type="number" min="0.01" max="1000" step="0.01" defaultValue={work?.lotLengthM ?? "25"} required />
        </label>
      </div>

      {!work ? (
        <fieldset className="grid gap-2">
          <legend className="font-medium">Ambientes sugeridos, editáveis em Configurações</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {initialEnvironmentNames.map((name) => (
              <label className="flex items-start gap-2" key={name}>
                <input type="checkbox" name="environmentName" value={name} defaultChecked />
                <span>{name}</span>
              </label>
            ))}
          </div>
        </fieldset>
      ) : work.environmentNames?.map((name) => <input key={name} type="hidden" name="environmentName" value={name} />)}

      <fieldset className="grid gap-2">
        <legend className="font-medium">Características iniciais, editáveis</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {(Object.keys(initialFeatures) as WorkFeature[]).map((key) => (
            <label className="flex items-start gap-2" key={key}>
              <input
                type="checkbox"
                name={`feature:${key}`}
                defaultChecked={work ? work.features?.[key] ?? false : initialFeatures[key]}
              />
              <span>{featureLabels[key]}</span>
            </label>
          ))}
        </div>
      </fieldset>

      {state.error ? (
        <div role="alert">
          <p>{state.error}</p>
          {state.workId ? <a className="underline" href={`/configuracoes?workId=${state.workId}`}>Abrir Configurações e concluir</a> : null}
        </div>
      ) : null}
      <button className="w-fit rounded bg-slate-900 px-4 py-2 text-white disabled:opacity-60" type="submit" disabled={pending}>
        {pending ? "Salvando…" : work ? "Salvar alterações" : "Criar obra"}
      </button>
    </form>
  );
}
