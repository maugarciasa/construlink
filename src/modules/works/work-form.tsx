"use client";

import { useActionState } from "react";
import Link from "next/link";
import { Building2, CheckSquare, Layers, MapPin } from "lucide-react";
import { createWorkAction, updateWorkAction } from "./actions";
import { featureLabels, initialEnvironmentNames, initialFeatures, type WorkFeature } from "./defaults";
import type { ActionState } from "./actions";
import { Button, Card, FieldError, FieldLabel, Input } from "@/components/ui";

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

      {/* Section 1: Identification & Dimensions */}
      <Card>
        <div className="flex items-center gap-2 border-b border-[var(--line)] pb-3">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)]">
            <Building2 size={18} />
          </span>
          <div>
            <h2 className="text-base font-bold text-[var(--text)]">Dados do Projeto e Terreno</h2>
            <p className="text-xs text-[var(--muted)]">Informações cadastrais básicas da edificação</p>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-1.5 sm:col-span-2">
            <FieldLabel htmlFor="work-name">Nome da obra / Projeto</FieldLabel>
            <Input
              defaultValue={work?.name ?? ""}
              id="work-name"
              maxLength={120}
              name="name"
              placeholder="Ex.: Casa no Bosque, Residencial Aurora"
              required
            />
          </div>

          <div className="grid gap-1.5 sm:col-span-2">
            <FieldLabel htmlFor="building-type">Tipo de residência</FieldLabel>
            <Input
              defaultValue={work?.buildingType ?? "Residência térrea"}
              id="building-type"
              maxLength={80}
              name="buildingType"
              placeholder="Ex.: Sobrado, Residência térrea"
              required
            />
          </div>

          <div className="grid gap-1.5">
            <FieldLabel htmlFor="lot-width">Largura do terreno (metros)</FieldLabel>
            <Input
              defaultValue={work?.lotWidthM ?? "10"}
              id="lot-width"
              max="1000"
              min="0.01"
              name="lotWidthM"
              required
              step="0.01"
              type="number"
            />
          </div>

          <div className="grid gap-1.5">
            <FieldLabel htmlFor="lot-length">Comprimento do terreno (metros)</FieldLabel>
            <Input
              defaultValue={work?.lotLengthM ?? "25"}
              id="lot-length"
              max="1000"
              min="0.01"
              name="lotLengthM"
              required
              step="0.01"
              type="number"
            />
          </div>
        </div>
      </Card>

      {/* Section 2: Environments */}
      {!work ? (
        <Card>
          <div className="flex items-center gap-2 border-b border-[var(--line)] pb-3">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)]">
              <MapPin size={18} />
            </span>
            <div>
              <h2 className="text-base font-bold text-[var(--text)]">Ambientes Sugeridos</h2>
              <p className="text-xs text-[var(--muted)]">Selecione os cômodos iniciais (você pode editar ou adicionar outros em Configurações)</p>
            </div>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2">
            {initialEnvironmentNames.map((name) => (
              <label
                className="flex items-center gap-3 rounded-xl border border-[var(--line)] bg-[var(--surface-soft)]/50 p-3 text-sm font-medium transition hover:border-[var(--accent)] hover:bg-[var(--surface-soft)] cursor-pointer"
                key={name}
              >
                <input
                  className="h-4 w-4 rounded accent-[var(--accent)] cursor-pointer"
                  defaultChecked
                  name="environmentName"
                  type="checkbox"
                  value={name}
                />
                <span className="text-[var(--text)]">{name}</span>
              </label>
            ))}
          </div>
        </Card>
      ) : (
        work.environmentNames?.map((name) => <input key={name} name="environmentName" type="hidden" value={name} />)
      )}

      {/* Section 3: Features */}
      <Card>
        <div className="flex items-center gap-2 border-b border-[var(--line)] pb-3">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)]">
            <Layers size={18} />
          </span>
          <div>
            <h2 className="text-base font-bold text-[var(--text)]">Características e Especificações</h2>
            <p className="text-xs text-[var(--muted)]">Definições construtivas e itens estruturais do imóvel</p>
          </div>
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2">
          {(Object.keys(initialFeatures) as WorkFeature[]).map((key) => (
            <label
              className="flex items-center gap-3 rounded-xl border border-[var(--line)] bg-[var(--surface-soft)]/50 p-3 text-sm font-medium transition hover:border-[var(--accent)] hover:bg-[var(--surface-soft)] cursor-pointer"
              key={key}
            >
              <input
                className="h-4 w-4 rounded accent-[var(--accent)] cursor-pointer"
                defaultChecked={work ? work.features?.[key] ?? false : initialFeatures[key]}
                name={`feature:${key}`}
                type="checkbox"
              />
              <span className="text-[var(--text)]">{featureLabels[key]}</span>
            </label>
          ))}
        </div>
      </Card>

      {state.error ? (
        <div
          className="rounded-xl border border-[var(--danger)] bg-[color-mix(in_srgb,var(--danger)_10%,var(--surface))] p-4 text-sm font-medium text-[var(--danger)]"
          role="alert"
        >
          <p>{state.error}</p>
          {state.workId ? (
            <Link className="mt-2 inline-block font-bold underline" href={`/configuracoes?workId=${state.workId}`}>
              Abrir Configurações e concluir
            </Link>
          ) : null}
        </div>
      ) : null}

      <div className="flex items-center justify-end gap-3 pt-2">
        <Link
          className="inline-flex h-11 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--surface)] px-5 text-sm font-semibold text-[var(--text)] hover:bg-[var(--surface-soft)] transition"
          href="/obras"
        >
          Cancelar
        </Link>
        <Button
          className="min-w-[10rem]"
          disabled={pending}
          size="lg"
          type="submit"
          variant="primary"
        >
          {pending ? "Salvando..." : work ? "Salvar alterações" : "Criar obra"}
        </Button>
      </div>
    </form>
  );
}
