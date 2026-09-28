"use client";

import { useActionState } from "react";
import { Button, EmptyState, FieldLabel, Input } from "@/components/ui";
import { formatCents, formatDecimalInput, formatUnitPrice } from "./format";
import {
  createBudgetDraftAction,
  createForecastDraftAction,
  deleteBudgetLineAction,
  publishBudgetAction,
  publishForecastAction,
  saveBudgetLineAction,
  saveForecastLineAction,
  type BudgetActionState,
} from "./actions";
import type { BudgetLineSnapshot, BudgetSnapshot, BudgetVersion, ForecastSnapshot, ForecastVersion } from "./schema";

type Classification = { id: string; name: string; domain?: string };
type ScopeItem = { id: string; name: string; unit: string };

function includeArchivedSnapshot(
  options: Classification[],
  id: string | null | undefined,
  name: string | null | undefined,
) {
  if (!id || !name || options.some((option) => option.id === id)) return options;
  return [...options, { id, name: `${name} (arquivada)` }];
}

function ActionFeedback({ state }: { state: BudgetActionState }) {
  if (state.error) return <p className="text-sm text-[var(--danger)]" role="alert">{state.error}</p>;
  if (state.success) return <p className="text-sm text-[var(--success)]" role="status">{state.success}</p>;
  return null;
}

export function BudgetDraftStart({ workId, hasBudget }: { workId: string; hasBudget: boolean }) {
  const [state, action, pending] = useActionState<BudgetActionState, FormData>(createBudgetDraftAction, {});
  return (
    <form action={action} className="budget-start-form">
      <input name="workId" type="hidden" value={workId} />
      {hasBudget ? (
        <div className="budget-start-fields">
          <FieldLabel htmlFor={`budget-reason-${workId}`}>Motivo da revisão</FieldLabel>
          <Input autoComplete="off" id={`budget-reason-${workId}`} maxLength={500} name="reason" required />
          <Button disabled={pending} type="submit" variant="primary">{pending ? "Criando…" : "Criar revisão"}</Button>
        </div>
      ) : (
        <>
          <input name="reason" type="hidden" value="Orçamento inicial" />
          <Button disabled={pending} type="submit" variant="primary">{pending ? "Criando…" : "Iniciar orçamento inicial"}</Button>
        </>
      )}
      <ActionFeedback state={state} />
    </form>
  );
}

function SelectField({
  id,
  label,
  name,
  options,
  defaultValue,
  emptyLabel,
}: {
  id: string;
  label: string;
  name: string;
  options: Array<{ id: string; name: string }>;
  defaultValue?: string;
  emptyLabel?: string;
}) {
  return (
    <div className="grid gap-1.5">
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <select defaultValue={defaultValue ?? ""} id={id} name={name}>
        {emptyLabel ? <option value="">{emptyLabel}</option> : null}
        {options.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
      </select>
    </div>
  );
}

function BudgetLineForm({
  workId,
  draft,
  line,
  categories,
  stages,
  environments,
}: {
  workId: string;
  draft: BudgetVersion;
  line?: BudgetLineSnapshot;
  categories: Classification[];
  stages: Classification[];
  environments: Classification[];
}) {
  const [state, action, pending] = useActionState<BudgetActionState, FormData>(saveBudgetLineAction, {});
  const key = line?.line_id ?? "new";
  const suffix = line ? ` — ${line.name}` : "";
  const categoryOptions = includeArchivedSnapshot(categories, line?.category_id, line?.category_name);
  const stageOptions = includeArchivedSnapshot(stages, line?.stage_id, line?.stage_name);
  const environmentOptions = includeArchivedSnapshot(environments, line?.environment_id, line?.environment_name);
  return (
    <form action={action} className="budget-line-form">
      <input name="workId" type="hidden" value={workId} />
      <input name="draftId" type="hidden" value={draft.id} />
      <input name="expectedVersion" type="hidden" value={draft.version} />
      <input name="lineId" type="hidden" value={line?.line_id ?? ""} />
      <input name="scopeItemId" type="hidden" value={line?.scope_item_id ?? ""} />
      <fieldset className="grid gap-4">
        <legend className="px-1 font-semibold">{line ? `Item: ${line.name}` : "Novo item do escopo"}</legend>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <div className="grid gap-1.5 sm:col-span-2">
            <FieldLabel htmlFor={`name-${key}`}>Nome do item{suffix}</FieldLabel>
            <Input autoComplete="off" defaultValue={line?.name ?? ""} id={`name-${key}`} maxLength={160} name="name" required />
          </div>
          <div className="grid gap-1.5">
            <FieldLabel htmlFor={`item-type-${key}`}>Tipo do item{suffix}</FieldLabel>
            <select defaultValue={line?.item_type ?? "material"} id={`item-type-${key}`} name="itemType">
              <option value="material">Material</option>
              <option value="labor">Mão de obra</option>
              <option value="service">Serviço</option>
              <option value="land">Terreno</option>
              <option value="documentation">Documentação</option>
              <option value="financing">Financiamento</option>
              <option value="other">Outro</option>
            </select>
          </div>
          <div className="grid gap-1.5">
            <FieldLabel htmlFor={`domain-${key}`}>Grupo de custo{suffix}</FieldLabel>
            <select defaultValue={line?.cost_domain ?? "construction"} id={`domain-${key}`} name="costDomain">
              <option value="construction">Construção</option>
              <option value="land">Terreno</option>
              <option value="documentation">Documentação</option>
              <option value="financing">Financiamento</option>
              <option value="other">Outro</option>
            </select>
          </div>
          <SelectField
            defaultValue={line?.category_id}
            id={`category-${key}`}
            label={`Categoria${suffix}`}
            name="categoryId"
            options={categoryOptions}
          />
          <SelectField
            defaultValue={line?.stage_id ?? ""}
            emptyLabel="Sem etapa"
            id={`stage-${key}`}
            label={`Etapa${suffix}`}
            name="stageId"
            options={stageOptions}
          />
          <SelectField
            defaultValue={line?.environment_id ?? ""}
            emptyLabel="Sem ambiente"
            id={`environment-${key}`}
            label={`Ambiente${suffix}`}
            name="environmentId"
            options={environmentOptions}
          />
          <div className="grid gap-1.5">
            <FieldLabel htmlFor={`unit-${key}`}>Unidade{suffix}</FieldLabel>
            <Input autoComplete="off" defaultValue={line?.unit ?? "un"} id={`unit-${key}`} maxLength={32} name="unit" required />
          </div>
          <div className="grid gap-1.5">
            <FieldLabel htmlFor={`quantity-${key}`}>Quantidade{suffix}</FieldLabel>
            <Input autoComplete="off" defaultValue={line ? formatDecimalInput(line.quantity) : ""} id={`quantity-${key}`} inputMode="decimal" name="quantity" placeholder="0,00" required />
          </div>
          <div className="grid gap-1.5">
            <FieldLabel htmlFor={`unit-price-${key}`}>Preço unitário{suffix}</FieldLabel>
            <Input autoComplete="off" defaultValue={line ? formatUnitPrice(line.unit_price).replace(/^R\$\s*/, "") : ""} id={`unit-price-${key}`} inputMode="decimal" name="unitPrice" placeholder="0,00" required />
          </div>
          <div className="grid gap-1.5 sm:col-span-2">
            <FieldLabel htmlFor={`notes-${key}`}>Observações{suffix}</FieldLabel>
            <Input autoComplete="off" defaultValue={line?.notes ?? ""} id={`notes-${key}`} maxLength={1000} name="notes" />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button disabled={pending || categories.length === 0} type="submit" variant="primary">
            {pending ? "Salvando…" : line ? "Salvar item" : "Adicionar ao orçamento"}
          </Button>
          <ActionFeedback state={state} />
        </div>
      </fieldset>
    </form>
  );
}

function DraftPublisher({ workId, draft }: { workId: string; draft: BudgetVersion }) {
  const [state, action, pending] = useActionState<BudgetActionState, FormData>(publishBudgetAction, {});
  return (
    <form action={action} className="flex flex-wrap items-center gap-3 border-t border-border pt-4">
      <input name="workId" type="hidden" value={workId} />
      <input name="draftId" type="hidden" value={draft.id} />
      <input name="expectedVersion" type="hidden" value={draft.version} />
      <Button disabled={pending || draft.lines.length === 0} type="submit" variant="primary">
        {pending ? "Publicando…" : "Publicar orçamento"}
      </Button>
      <p className="text-sm text-slate-600">A publicação congela esta versão no histórico.</p>
      <ActionFeedback state={state} />
    </form>
  );
}

function BudgetDraft({
  workId,
  draft,
  categories,
  stages,
  environments,
}: {
  workId: string;
  draft: BudgetVersion;
  categories: Classification[];
  stages: Classification[];
  environments: Classification[];
}) {
  return (
    <section aria-labelledby="budget-draft-title" className="budget-section">
      <div className="budget-section-heading">
        <div>
          <p className="budget-eyebrow">Versão {draft.version_number} · rascunho</p>
          <h2 className="budget-section-title" id="budget-draft-title">{draft.reason}</h2>
          <p className="text-sm text-slate-600">Edite o escopo e publique quando a conferência terminar.</p>
        </div>
        <p className="budget-amount" aria-label="Total do rascunho">
          {formatCents(draft.lines.reduce((total, line) => total + BigInt(line.line_total_cents), BigInt(0)).toString())}
        </p>
      </div>
      <div className="grid gap-4">
        {draft.lines.map((line) => (
          <div className="budget-line-card" key={line.line_id}>
            <BudgetLineForm
              categories={categories}
              draft={draft}
              environments={environments}
              line={line}
              stages={stages}
              workId={workId}
            />
            <DeleteBudgetLine workId={workId} draft={draft} line={line} />
          </div>
        ))}
        <BudgetLineForm categories={categories} draft={draft} environments={environments} stages={stages} workId={workId} />
      </div>
      <DraftPublisher draft={draft} workId={workId} />
    </section>
  );
}

function DeleteBudgetLine({ workId, draft, line }: { workId: string; draft: BudgetVersion; line: BudgetLineSnapshot }) {
  const [state, action, pending] = useActionState<BudgetActionState, FormData>(deleteBudgetLineAction, {});
  return (
    <form action={action} className="budget-line-delete">
      <input name="workId" type="hidden" value={workId} />
      <input name="draftId" type="hidden" value={draft.id} />
      <input name="lineId" type="hidden" value={line.line_id} />
      <input name="expectedVersion" type="hidden" value={draft.version} />
      <Button disabled={pending} type="submit" variant="secondary">{pending ? "Removendo…" : `Remover ${line.name}`}</Button>
      <ActionFeedback state={state} />
    </form>
  );
}

function BudgetHistory({ versions }: { versions: BudgetVersion[] }) {
  const published = versions.filter((version) => version.status !== "draft");
  if (published.length === 0) {
    return <EmptyState title="Nenhuma versão publicada" description="Valores só passam a integrar o orçamento vigente após publicação." />;
  }
  return (
    <section aria-labelledby="budget-history-title" className="budget-section">
      <div className="budget-section-heading">
        <div>
          <p className="budget-eyebrow">Registro permanente</p>
          <h2 className="budget-section-title" id="budget-history-title">Histórico de versões</h2>
        </div>
      </div>
      <ol className="budget-history-list">
        {published.map((version) => (
          <li className="budget-history-row" key={version.id}>
            <div>
              <p className="font-semibold">
                {version.is_initial ? "Orçamento inicial" : `Versão ${version.version_number}`}
                {version.is_current ? <span className="budget-status">Vigente</span> : null}
              </p>
              <p className="text-sm text-slate-600">{version.reason}</p>
              <p className="text-sm text-slate-600">{version.lines.length} {version.lines.length === 1 ? "item" : "itens"}</p>
            </div>
            <p className="budget-amount">{formatCents(version.total_cents)}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function BudgetWorkspace({
  workId,
  budget,
  draft,
  categories,
  stages,
  environments,
  forecast,
  forecastDraft,
  scopeItems,
  today,
}: {
  workId: string;
  budget: BudgetSnapshot;
  draft?: BudgetVersion;
  categories: Classification[];
  stages: Classification[];
  environments: Classification[];
  forecast: ForecastSnapshot;
  forecastDraft?: ForecastVersion;
  scopeItems: ScopeItem[];
  today: string;
}) {
  return (
    <div className="budget-page">
      <header className="grid gap-2">
        <p className="budget-eyebrow">Planejamento · valores revisáveis</p>
        <h1 className="budget-page-title">Orçamento</h1>
        <p className="max-w-2xl text-slate-600">
          Registre quantidades e preços previstos por item. Publicações ficam versionadas; compromissos e custos reais são acompanhados no financeiro.
        </p>
      </header>

      <section aria-label="Orçamento vigente" className="budget-current">
        <div>
          <p className="budget-eyebrow">Orçamento vigente</p>
          <p className="budget-current-value">
            {budget.current_total_cents === null ? "Não definido" : formatCents(budget.current_total_cents)}
          </p>
          <p className="text-sm text-slate-600">
            {budget.initial_total_cents === null
              ? "A versão inicial ainda não foi publicada."
              : `Versão inicial: ${formatCents(budget.initial_total_cents)}`}
          </p>
        </div>
        {!draft ? <BudgetDraftStart hasBudget={budget.has_budget} workId={workId} /> : null}
      </section>

      {draft ? (
        <BudgetDraft categories={categories} draft={draft} environments={environments} stages={stages} workId={workId} />
      ) : null}
      <BudgetHistory versions={budget.versions} />

      <ForecastSection
        forecast={forecast}
        forecastDraft={forecastDraft}
        scopeItems={scopeItems}
        today={today}
        workId={workId}
      />
    </div>
  );
}

function ForecastStart({ workId, today }: { workId: string; today: string }) {
  const [state, action, pending] = useActionState<BudgetActionState, FormData>(createForecastDraftAction, {});
  return (
    <form action={action} className="forecast-start-form">
      <input name="workId" type="hidden" value={workId} />
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <FieldLabel htmlFor={`forecast-reason-${workId}`}>Motivo da revisão da estimativa</FieldLabel>
          <Input autoComplete="off" id={`forecast-reason-${workId}`} maxLength={500} name="reason" required />
        </div>
        <div className="grid gap-1.5">
          <FieldLabel htmlFor={`forecast-date-${workId}`}>Revisada em</FieldLabel>
          <Input defaultValue={today} id={`forecast-date-${workId}`} max={today} name="asOf" required type="date" />
        </div>
      </div>
      <label className="flex items-start gap-3 text-sm">
        <input name="coverageComplete" type="checkbox" />
        <span>Esta estimativa cobre todo o escopo ativo. Marque somente após conferir todos os itens.</span>
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <Button disabled={pending} type="submit" variant="secondary">{pending ? "Criando…" : "Criar revisão de U"}</Button>
        <ActionFeedback state={state} />
      </div>
    </form>
  );
}

function ForecastLineForm({
  workId,
  draft,
  scopeItems,
}: {
  workId: string;
  draft: ForecastVersion;
  scopeItems: ScopeItem[];
}) {
  const [state, action, pending] = useActionState<BudgetActionState, FormData>(saveForecastLineAction, {});
  const values = new Map(draft.lines.map((line) => [line.scope_item_id, line]));
  return (
    <div className="grid gap-3">
      {scopeItems.map((item) => {
        const line = values.get(item.id);
        return (
          <form action={action} className="forecast-line-row" key={item.id}>
            <input name="workId" type="hidden" value={workId} />
            <input name="draftId" type="hidden" value={draft.id} />
            <input name="expectedVersion" type="hidden" value={draft.version} />
            <input name="scopeItemId" type="hidden" value={item.id} />
            <div>
              <p className="font-semibold">{item.name}</p>
              <p className="text-sm text-slate-600">{line ? "Estimativa manual registrada" : "Sem estimativa nesta revisão"}</p>
            </div>
            <label className="grid gap-1.5" htmlFor={`remaining-${draft.id}-${item.id}`}>
              <span className="text-sm">Custo restante (R$)</span>
              <Input
                defaultValue={line ? formatCents(line.remaining_cost_cents).replace(/^-?R\$\s*/, "") : "0,00"}
                id={`remaining-${draft.id}-${item.id}`}
                inputMode="decimal"
                name="remainingCost"
                required
              />
            </label>
            <label className="grid gap-1.5" htmlFor={`forecast-note-${draft.id}-${item.id}`}>
              <span className="text-sm">Base da estimativa</span>
              <Input defaultValue={line?.note ?? ""} id={`forecast-note-${draft.id}-${item.id}`} maxLength={1000} name="note" />
            </label>
            <Button disabled={pending} type="submit" variant="secondary">Salvar U</Button>
          </form>
        );
      })}
      <ActionFeedback state={state} />
    </div>
  );
}

function ForecastPublisher({ workId, draft }: { workId: string; draft: ForecastVersion }) {
  const [state, action, pending] = useActionState<BudgetActionState, FormData>(publishForecastAction, {});
  return (
    <form action={action} className="flex flex-wrap items-center gap-3 border-t border-border pt-4">
      <input name="workId" type="hidden" value={workId} />
      <input name="draftId" type="hidden" value={draft.id} />
      <input name="expectedVersion" type="hidden" value={draft.version} />
      <Button disabled={pending || draft.lines.length === 0} type="submit" variant="primary">
        {pending ? "Publicando…" : "Publicar estimativa U"}
      </Button>
      <p className="text-sm text-slate-600">U é manual. Nenhum valor do orçamento ou compromisso é subtraído automaticamente.</p>
      <ActionFeedback state={state} />
    </form>
  );
}

function ForecastSection({
  workId,
  forecast,
  forecastDraft,
  scopeItems,
  today,
}: {
  workId: string;
  forecast: ForecastSnapshot;
  forecastDraft?: ForecastVersion;
  scopeItems: ScopeItem[];
  today: string;
}) {
  return (
    <section aria-labelledby="forecast-title" className="budget-section">
      <div className="budget-section-heading">
        <div>
          <p className="budget-eyebrow">Projeção revisada por você</p>
          <h2 className="budget-section-title" id="forecast-title">Custo restante estimado U</h2>
          <p className="text-sm text-slate-600">U registra manualmente o custo que ainda falta para cada item do escopo.</p>
        </div>
        {forecast.has_forecast ? (
          <p className="budget-amount">
            {forecast.total_remaining_cost_cents === null ? "—" : formatCents(forecast.total_remaining_cost_cents)}
          </p>
        ) : null}
      </div>
      {forecast.is_stale ? (
        <p className="budget-warning" role="status">Compromissos ou custos mudaram após esta revisão. Atualize U antes de confiar na projeção.</p>
      ) : null}
      {forecast.has_forecast && !forecast.coverage_complete ? (
        <p className="text-sm text-[var(--warning)]">
          Estimativa parcial: {forecast.missing_scope_items} {forecast.missing_scope_items === 1 ? "item ativo sem cobertura" : "itens ativos sem cobertura"}.
        </p>
      ) : null}
      {forecast.as_of ? <p className="text-sm text-slate-600">Revisada em {forecast.as_of}.</p> : null}
      {scopeItems.length === 0 ? (
        <EmptyState title="Ainda não há itens de escopo" description="Crie e publique itens no orçamento antes de revisar custos restantes." />
      ) : forecastDraft ? (
        <div className="grid gap-4">
          <p className="text-sm text-slate-600">Rascunho: {forecastDraft.reason}. Itens sem valor informado continuam descobertos.</p>
          <ForecastLineForm draft={forecastDraft} scopeItems={scopeItems} workId={workId} />
          <ForecastPublisher draft={forecastDraft} workId={workId} />
        </div>
      ) : (
        <div className="grid gap-4">
          {forecast.versions.filter((version) => version.status !== "draft").map((version) => (
            <article className="forecast-history-row" key={version.id}>
              <div>
                <p className="font-semibold">
                  {version.reason}
                  {version.status === "stale" ? <span className="budget-status">Rascunho desatualizado</span> : version.is_stale ? <span className="budget-status">Desatualizada</span> : null}
                  {version.is_current ? <span className="budget-status">Vigente</span> : null}
                </p>
                <p className="text-sm text-slate-600">
                  {version.status === "stale" ? "Não publicado · estimativa preservada para consulta" : `Versão ${version.version_number} · revisada em ${version.as_of}`}
                </p>
              </div>
              <p className="budget-amount">{formatCents(version.total_remaining_cost_cents)}</p>
            </article>
          ))}
          <ForecastStart today={today} workId={workId} />
        </div>
      )}
    </section>
  );
}
