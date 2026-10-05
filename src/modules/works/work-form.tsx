"use client";

import { useActionState, useMemo, useState } from "react";
import Link from "next/link";
import {
  Building2,
  Check,
  Layers,
  MapPin,
  Plus,
  Ruler,
  Trash2,
  X,
} from "lucide-react";
import { createWorkAction, updateWorkAction } from "./actions";
import {
  initialEnvironmentNames,
  type WorkFeature,
} from "./defaults";
import type { ActionState } from "./actions";
import { Button, Card, FieldLabel, Input } from "@/components/ui";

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

const BUILDING_PRESETS = [
  "Residência térrea",
  "Sobrado",
  "Casa em condomínio",
  "Geminada / Vila",
  "Edícula / Lazer",
  "Reforma / Ampliação",
];

const ENV_CATEGORIES = [
  {
    title: "Área Social & Trabalho",
    badge: "Social",
    items: [
      "Sala de estar e jantar integradas à cozinha",
      "Escritório",
      "Banheiro social",
    ],
  },
  {
    title: "Área Íntima",
    badge: "Íntimo",
    items: [
      "Suíte master frontal com closet",
      "Suíte secundária",
      "Quarto adicional",
    ],
  },
  {
    title: "Serviço, Lazer & Garagem",
    badge: "Serviço & Lazer",
    items: [
      "Garagem para dois carros",
      "Área gourmet nos fundos",
      "Jardim/recuo frontal",
      "Lavanderia",
    ],
  },
];

const INFRASTRUCTURE_FEATURES = [
  { key: "pool", label: "Piscina privativa", icon: "🏊" },
  { key: "solarEnergy", label: "Energia Solar Fotovoltaica", icon: "☀️" },
  { key: "rainwater", label: "Cisterna / Reúso pluvial", icon: "💧" },
  { key: "evCharger", label: "Tomada para veículo elétrico", icon: "⚡" },
  { key: "automation", label: "Infraestrutura de Automação", icon: "🤖" },
  { key: "acInfra", label: "Tubulação de Ar-Condicionado em todos os cômodos", icon: "❄️" },
] as const;

export function WorkForm({
  work,
  submissionKey,
}: {
  work?: WorkFormValues;
  submissionKey?: string;
}) {
  const action = work ? updateWorkAction : createWorkAction;
  const [state, formAction, pending] = useActionState<ActionState, FormData>(action, {});

  // 1. Dimensões e Tipo de Obra
  const [buildingType, setBuildingType] = useState(work?.buildingType ?? "Residência térrea");
  const [lotWidthM, setLotWidthM] = useState(work?.lotWidthM ?? "10");
  const [lotLengthM, setLotLengthM] = useState(work?.lotLengthM ?? "25");

  // Cálculo da área do terreno em tempo real
  const lotAreaM2 = useMemo(() => {
    const w = parseFloat(lotWidthM.replace(",", "."));
    const l = parseFloat(lotLengthM.replace(",", "."));
    if (!isNaN(w) && !isNaN(l) && w > 0 && l > 0) {
      return (w * l).toLocaleString("pt-BR", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
    }
    return null;
  }, [lotWidthM, lotLengthM]);

  // 2. Ambientes
  const initialEnvs = useMemo(() => {
    return new Set(work?.environmentNames ?? initialEnvironmentNames);
  }, [work]);

  const [selectedEnvs, setSelectedEnvs] = useState<Set<string>>(initialEnvs);
  const [customEnvs, setCustomEnvs] = useState<string[]>([]);
  const [newEnvInput, setNewEnvInput] = useState("");
  const [isAddingEnv, setIsAddingEnv] = useState(false);

  function toggleEnv(name: string) {
    setSelectedEnvs((prev) => {
      const next = new Set(prev);
      if (next.has(name)) {
        next.delete(name);
      } else {
        next.add(name);
      }
      return next;
    });
  }

  function selectAllEnvs() {
    const all = new Set([
      ...initialEnvironmentNames,
      ...customEnvs,
    ]);
    setSelectedEnvs(all);
  }

  function clearAllEnvs() {
    setSelectedEnvs(new Set());
  }

  function handleAddCustomEnv(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = newEnvInput.trim();
    if (!trimmed) return;
    if (!customEnvs.includes(trimmed) && !(initialEnvironmentNames as readonly string[]).includes(trimmed)) {
      setCustomEnvs((prev) => [...prev, trimmed]);
      setSelectedEnvs((prev) => new Set(prev).add(trimmed));
    }
    setNewEnvInput("");
    setIsAddingEnv(false);
  }

  function handleRemoveCustomEnv(name: string) {
    setCustomEnvs((prev) => prev.filter((item) => item !== name));
    setSelectedEnvs((prev) => {
      const next = new Set(prev);
      next.delete(name);
      return next;
    });
  }

  return (
    <form action={formAction} className="grid gap-6">
      <input type="hidden" name="workId" value={work?.id ?? submissionKey ?? ""} />
      {work?.version ? <input type="hidden" name="expectedVersion" value={work.version} /> : null}

      {/* Hidden inputs para sincronizar com o schema backend de initialFeatures */}
      {(work?.features ? work.features.frontGarden : selectedEnvs.has("Jardim/recuo frontal")) && (
        <input type="hidden" name="feature:frontGarden" value="on" />
      )}
      {(work?.features ? work.features.twoCarGarage : selectedEnvs.has("Garagem para dois carros")) && (
        <input type="hidden" name="feature:twoCarGarage" value="on" />
      )}
      {(work?.features ? work.features.masterSuiteFrontWithCloset : selectedEnvs.has("Suíte master frontal com closet")) && (
        <input type="hidden" name="feature:masterSuiteFrontWithCloset" value="on" />
      )}
      {(work?.features ? work.features.office : selectedEnvs.has("Escritório")) && (
        <input type="hidden" name="feature:office" value="on" />
      )}
      {(work?.features ? work.features.integratedLivingDiningKitchen : selectedEnvs.has("Sala de estar e jantar integradas à cozinha")) && (
        <input type="hidden" name="feature:integratedLivingDiningKitchen" value="on" />
      )}
      {(work?.features ? work.features.extraBedroom : selectedEnvs.has("Quarto adicional")) && (
        <input type="hidden" name="feature:extraBedroom" value="on" />
      )}
      {(work?.features ? work.features.socialBathroom : selectedEnvs.has("Banheiro social")) && (
        <input type="hidden" name="feature:socialBathroom" value="on" />
      )}
      {(work?.features ? work.features.secondarySuite : selectedEnvs.has("Suíte secundária")) && (
        <input type="hidden" name="feature:secondarySuite" value="on" />
      )}
      {(work?.features ? work.features.rearGourmetArea : selectedEnvs.has("Área gourmet nos fundos")) && (
        <input type="hidden" name="feature:rearGourmetArea" value="on" />
      )}
      {(work?.features ? work.features.laundry : selectedEnvs.has("Lavanderia")) && (
        <input type="hidden" name="feature:laundry" value="on" />
      )}

      {/* Hidden inputs para cada ambiente selecionado */}
      {Array.from(selectedEnvs).map((name) => (
        <input key={name} type="hidden" name="environmentName" value={name} />
      ))}

      {/* Seção 1: Dados do Projeto e Terreno */}
      <Card className="shadow-xs border-[var(--line)]">
        <div className="flex items-center gap-3 border-b border-[var(--line)] pb-3.5">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-[var(--accent-soft)] text-[var(--action)]">
            <Building2 size={20} />
          </span>
          <div>
            <h2 className="text-base font-bold text-[var(--text)] tracking-tight">Dados do Projeto e Terreno</h2>
            <p className="text-xs text-[var(--muted)]">Identificação e dimensões cadastrais básicas do lote</p>
          </div>
        </div>

        <div className="grid gap-5 sm:grid-cols-2 pt-1">
          <div className="grid gap-1.5 sm:col-span-2">
            <FieldLabel htmlFor="work-name">Nome da obra / Projeto</FieldLabel>
            <Input
              defaultValue={work?.name ?? ""}
              id="work-name"
              maxLength={120}
              name="name"
              placeholder="Ex.: Casa no Bosque, Residencial Aurora, Casa das Paineiras"
              required
            />
          </div>

          <div className="grid gap-2 sm:col-span-2">
            <FieldLabel htmlFor="building-type">Tipo de residência</FieldLabel>
            <div className="flex flex-wrap gap-2 mb-1">
              {BUILDING_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setBuildingType(preset)}
                  className={`text-xs px-3 py-1.5 rounded-full border transition-all active:scale-[0.98] ${
                    buildingType === preset
                      ? "border-[var(--action)] bg-[var(--accent-soft)] text-[var(--action)] font-bold shadow-xs"
                      : "border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] hover:border-[var(--line-strong)] hover:text-[var(--text)]"
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
            <Input
              value={buildingType}
              onChange={(e) => setBuildingType(e.target.value)}
              id="building-type"
              maxLength={80}
              name="buildingType"
              placeholder="Ex.: Sobrado, Residência térrea"
              required
            />
          </div>

          <div className="grid gap-1.5">
            <FieldLabel htmlFor="lot-width">Largura do terreno (m)</FieldLabel>
            <Input
              value={lotWidthM}
              onChange={(e) => setLotWidthM(e.target.value)}
              id="lot-width"
              max="1000"
              min="0.01"
              name="lotWidthM"
              placeholder="Ex.: 10"
              required
              step="0.01"
              type="number"
            />
          </div>

          <div className="grid gap-1.5">
            <FieldLabel htmlFor="lot-length">Comprimento do terreno (m)</FieldLabel>
            <Input
              value={lotLengthM}
              onChange={(e) => setLotLengthM(e.target.value)}
              id="lot-length"
              max="1000"
              min="0.01"
              name="lotLengthM"
              placeholder="Ex.: 25"
              required
              step="0.01"
              type="number"
            />
          </div>

          {/* Badge dinâmico de área calculada */}
          <div className="sm:col-span-2">
            <div className="flex items-center justify-between rounded-xl bg-black/[0.03] dark:bg-white/[0.04] border border-[var(--line)] p-3 text-xs sm:text-sm">
              <span className="flex items-center gap-2 text-[var(--muted)]">
                <Ruler size={16} className="text-[var(--action)]" />
                <span>Área calculada do lote:</span>
              </span>
              <span className="font-extrabold text-[var(--text)] tracking-tight">
                {lotAreaM2 ? `${lotAreaM2} m²` : "Dimensões incompletas"}
              </span>
            </div>
          </div>
        </div>
      </Card>

      {/* Seção 2: Ambientes Sugeridos por Setor */}
      {!work ? (
        <Card className="shadow-xs border-[var(--line)]">
          <div className="flex flex-col gap-3 border-b border-[var(--line)] pb-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <span className="grid h-9 w-9 place-items-center rounded-xl bg-[var(--accent-soft)] text-[var(--action)]">
                <MapPin size={20} />
              </span>
              <div>
                <h2 className="text-base font-bold text-[var(--text)] tracking-tight">
                  Ambientes Iniciais da Residência
                </h2>
                <p className="text-xs text-[var(--muted)]">
                  Selecione os cômodos previstos no projeto ({selectedEnvs.size} selecionados)
                </p>
              </div>
            </div>

            {/* Ações de seleção rápida */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={selectAllEnvs}
                className="text-xs font-semibold px-2.5 py-1 rounded-lg border border-[var(--line)] text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--surface-soft)] active:scale-[0.98] transition"
              >
                Marcar todos
              </button>
              <button
                type="button"
                onClick={clearAllEnvs}
                className="text-xs font-semibold px-2.5 py-1 rounded-lg border border-[var(--line)] text-[var(--muted)] hover:text-[var(--danger)] hover:bg-[var(--surface-soft)] active:scale-[0.98] transition"
              >
                Limpar
              </button>
            </div>
          </div>

          {/* Categorias de Ambientes */}
          <div className="grid gap-6 pt-1">
            {ENV_CATEGORIES.map((group) => (
              <div key={group.title} className="grid gap-2.5">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-[var(--action)] bg-[var(--accent-soft)] px-2 py-0.5 rounded-md">
                    {group.badge}
                  </span>
                  <span className="text-xs font-bold text-[var(--muted)]">{group.title}</span>
                </div>

                <div className="grid gap-2.5 sm:grid-cols-2">
                  {group.items.map((name) => {
                    const isChecked = selectedEnvs.has(name);
                    return (
                      <div
                        key={name}
                        onClick={() => toggleEnv(name)}
                        className={`flex items-center gap-3 rounded-xl border p-3 text-sm font-medium transition cursor-pointer active:scale-[0.99] ${
                          isChecked
                            ? "border-[color-mix(in_srgb,var(--action)_60%,transparent)] bg-[color-mix(in_srgb,var(--accent-soft)_50%,var(--surface))] text-[var(--text)] shadow-xs"
                            : "border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] hover:border-[var(--line-strong)]"
                        }`}
                      >
                        <span
                          className={`grid h-5 w-5 place-items-center rounded-md border transition-all ${
                            isChecked
                              ? "border-[var(--action)] bg-[var(--action)] text-white"
                              : "border-[var(--line-strong)] bg-transparent"
                          }`}
                        >
                          {isChecked && <Check size={14} strokeWidth={3} />}
                        </span>
                        <span className="select-none flex-1 leading-snug">{name}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}

            {/* Ambientes Customizados adicionados pelo usuário */}
            {customEnvs.length > 0 && (
              <div className="grid gap-2.5 border-t border-[var(--line)] pt-4">
                <span className="text-xs font-bold text-[var(--action)] uppercase tracking-wider">
                  Ambientes Personalizados ({customEnvs.length})
                </span>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {customEnvs.map((name) => (
                    <div
                      key={name}
                      className="flex items-center justify-between rounded-xl border border-[var(--action)] bg-[var(--accent-soft)]/40 p-3 text-sm font-medium"
                    >
                      <div className="flex items-center gap-3 cursor-pointer flex-1" onClick={() => toggleEnv(name)}>
                        <span
                          className={`grid h-5 w-5 place-items-center rounded-md border transition-all ${
                            selectedEnvs.has(name)
                              ? "border-[var(--action)] bg-[var(--action)] text-white"
                              : "border-[var(--line-strong)] bg-transparent"
                          }`}
                        >
                          {selectedEnvs.has(name) && <Check size={14} strokeWidth={3} />}
                        </span>
                        <span>{name}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveCustomEnv(name)}
                        className="text-[var(--muted)] hover:text-[var(--danger)] p-1 transition"
                        title="Remover este ambiente"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Botão / Formulário para Adicionar Novo Ambiente */}
            <div className="border-t border-[var(--line)] pt-3">
              {isAddingEnv ? (
                <div className="flex items-center gap-2">
                  <Input
                    value={newEnvInput}
                    onChange={(e) => setNewEnvInput(e.target.value)}
                    placeholder="Ex.: Sala de Cinema, Adega, Oficina, Academia"
                    className="flex-1"
                    autoFocus
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleAddCustomEnv(e);
                      } else if (e.key === "Escape") {
                        setIsAddingEnv(false);
                      }
                    }}
                  />
                  <Button type="button" size="sm" variant="primary" onClick={handleAddCustomEnv}>
                    Adicionar
                  </Button>
                  <Button type="button" size="sm" variant="quiet" onClick={() => setIsAddingEnv(false)}>
                    <X size={16} />
                  </Button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setIsAddingEnv(true)}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--action)] hover:underline active:scale-[0.98] transition"
                >
                  <Plus size={15} />
                  Adicionar ambiente personalizado
                </button>
              )}
            </div>
          </div>
        </Card>
      ) : null}

      {/* Seção 3: Características e Infraestrutura */}
      <Card className="shadow-xs border-[var(--line)]">
        <div className="flex items-center gap-3 border-b border-[var(--line)] pb-3.5">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-[var(--accent-soft)] text-[var(--action)]">
            <Layers size={20} />
          </span>
          <div>
            <h2 className="text-base font-bold text-[var(--text)] tracking-tight">
              Infraestrutura & Lazer da Edificação
            </h2>
            <p className="text-xs text-[var(--muted)]">
              Equipamentos especiais e itens de valor agregado para a obra
            </p>
          </div>
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2 pt-1">
          {INFRASTRUCTURE_FEATURES.map((item) => (
            <label
              key={item.key}
              className="flex items-center gap-3 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3 text-sm font-medium transition hover:border-[var(--action)] hover:bg-[var(--surface-soft)]/50 cursor-pointer active:scale-[0.99]"
            >
              <input
                className="h-4 w-4 rounded accent-[var(--action)] cursor-pointer"
                defaultChecked={work?.features ? (work.features as Record<string, boolean | undefined>)?.[item.key] ?? false : false}
                name={`feature:${item.key}`}
                type="checkbox"
              />
              <span className="text-base select-none">{item.icon}</span>
              <span className="text-[var(--text)] select-none flex-1 leading-snug">{item.label}</span>
            </label>
          ))}
        </div>
      </Card>

      {/* Alerta de erro com visual polido */}
      {state.error ? (
        <div
          className="rounded-xl border border-[color-mix(in_srgb,var(--danger)_30%,transparent)] bg-[color-mix(in_srgb,var(--danger)_10%,var(--surface))] p-4 text-sm font-medium text-[var(--danger)]"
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

      {/* Rodapé com Botões de Ação no padrão Apple Design */}
      <div className="flex items-center justify-end gap-3 pt-2">
        <Link
          className="ui-button ui-button-secondary rounded-full px-6 text-sm font-semibold"
          href="/obras"
        >
          Cancelar
        </Link>
        <Button
          className="rounded-full px-8 min-w-[10rem] text-sm font-semibold shadow-[0_1px_2px_rgba(0,0,0,0.08),0_4px_14px_-2px_rgba(0,113,227,0.32)] active:scale-[0.98]"
          disabled={pending}
          size="lg"
          type="submit"
          variant="primary"
        >
          {pending ? "Salvando obra..." : work ? "Salvar alterações" : "Criar obra"}
        </Button>
      </div>
    </form>
  );
}
