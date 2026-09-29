"use client";

import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore, useTransition, type FormEvent } from "react";
import { appendLibraryVersionAction, openLibraryDocumentAction, saveLibraryItemAction, setLibraryNoticeWindowAction, updateLibraryItemAction } from "./library-actions";
import { libraryCategories, type DocumentLibraryItemSnapshot, type LibraryCategory } from "./library-schemas";
import { getWarrantyAlertStatus, type WarrantyAlertStatus } from "./warranty-alerts";

const categoryLabels: Record<LibraryCategory, string> = {
  project: "Projetos",
  contract: "Contratos",
  invoice: "Notas fiscais",
  receipt: "Comprovantes",
  photo: "Fotos",
  warranty: "Garantias",
  other: "Outros",
};

const subscribeToNothing = () => () => {};
const getHydrationSnapshot = () => true;
const getServerHydrationSnapshot = () => false;

type Metadata = Pick<DocumentLibraryItemSnapshot,
  "title" | "category" | "description" | "warrantyProvider" | "warrantyReference"
  | "warrantyStartsOn" | "warrantyExpiresOn" | "effectiveOn" | "expiresOn"
  | "stageId" | "environmentId" | "counterpartyId" | "tags">;

type ReferenceOption = { id: string; name: string; archived_at: string | null };

function dateLabel(value: string): string {
  const [year, month, day] = value.split("-").map(Number);
  return new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium", timeZone: "UTC" })
    .format(new Date(Date.UTC(year, month - 1, day)));
}

function timestampLabel(value: string): string {
  return new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(new Date(value));
}

function TextField({
  id,
  label,
  name,
  value,
  maxLength,
  required,
  multiline = false,
}: {
  id: string;
  label: string;
  name: string;
  value?: string | null;
  maxLength: number;
  required?: boolean;
  multiline?: boolean;
}) {
  const className = "w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-sm text-[var(--text)] outline-none transition focus-visible:ring-2 focus-visible:ring-[var(--accent)]";
  return (
    <label className="grid gap-1.5 text-sm font-medium" htmlFor={id}>
      {label}
      {multiline ? (
        <textarea className={`${className} min-h-20 resize-y`} id={id} maxLength={maxLength} name={name} defaultValue={value ?? ""} />
      ) : (
        <input className={className} id={id} maxLength={maxLength} name={name} defaultValue={value ?? ""} required={required} />
      )}
    </label>
  );
}

function CategoryField({
  id,
  value,
  onChange,
}: {
  id: string;
  value: LibraryCategory;
  onChange: (value: LibraryCategory) => void;
}) {
  return (
    <label className="grid gap-1.5 text-sm font-medium" htmlFor={id}>
      Categoria
      <select
        className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-sm text-[var(--text)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
        id={id}
        name="category"
        onChange={(event) => onChange(event.currentTarget.value as LibraryCategory)}
        value={value}
      >
        {libraryCategories.map((category) => <option key={category} value={category}>{categoryLabels[category]}</option>)}
      </select>
    </label>
  );
}

function DocumentDateFields({ prefix, warranty, metadata }: { prefix: string; warranty: boolean; metadata?: Metadata }) {
  return (
    <div className="grid gap-3 rounded-xl bg-[var(--surface-soft)] p-4 sm:grid-cols-2">
      {warranty ? <TextField id={`${prefix}-provider`} label="Fabricante ou responsável" name="warrantyProvider" value={metadata?.warrantyProvider} maxLength={160} /> : null}
      {warranty ? <TextField id={`${prefix}-reference`} label="Referência da garantia" name="warrantyReference" value={metadata?.warrantyReference} maxLength={120} /> : null}
      <label className="grid gap-1.5 text-sm font-medium" htmlFor={`${prefix}-starts`}>
        {warranty ? "Início da garantia" : "Data de vigência"}
        <input className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-sm text-[var(--text)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]" id={`${prefix}-starts`} name="effectiveOn" type="date" defaultValue={metadata?.effectiveOn ?? metadata?.warrantyStartsOn ?? ""} />
      </label>
      <label className="grid gap-1.5 text-sm font-medium" htmlFor={`${prefix}-expires`}>
        {warranty ? "Fim da garantia" : "Data de vencimento"}
        <input className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-sm text-[var(--text)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]" id={`${prefix}-expires`} name="expiresOn" type="date" defaultValue={metadata?.expiresOn ?? metadata?.warrantyExpiresOn ?? ""} />
      </label>
    </div>
  );
}

function ReferenceField({
  id,
  label,
  name,
  value = "",
  options,
}: {
  id: string;
  label: string;
  name: string;
  value?: string;
  options: ReferenceOption[];
}) {
  return (
    <label className="grid min-w-0 gap-1.5 text-sm font-medium" htmlFor={id}>
      {label}
      <select className="w-full min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-sm text-[var(--text)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]" defaultValue={value} id={id} name={name}>
        <option value="">Sem vínculo</option>
        {options.map((option) => <option key={option.id} value={option.id}>{option.name}{option.archived_at ? " (arquivado)" : ""}</option>)}
      </select>
    </label>
  );
}

function dateDaysRemaining(date: string, asOfDate: string): number {
  return Math.floor((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${asOfDate}T00:00:00Z`)) / 86_400_000);
}

const alertLabels: Record<WarrantyAlertStatus, string> = {
  expired: "Garantia vencida",
  soon: "Garantia próxima do vencimento",
  clear: "Garantia em dia",
};

function WarrantyStatusGroup({
  status,
  items,
  asOfDate,
}: {
  status: WarrantyAlertStatus;
  items: DocumentLibraryItemSnapshot[];
  asOfDate: string;
}) {
  return (
    <section aria-labelledby={`library-alert-${status}`} className="min-w-0 rounded-xl border border-[var(--border)] p-3">
      <h3 className="text-sm font-semibold" id={`library-alert-${status}`}>{alertLabels[status]} <span className="text-[var(--muted)]">({items.length})</span></h3>
      {items.length ? (
        <ul className="mt-2 grid gap-2">
          {items.map((item) => {
            const days = dateDaysRemaining(item.expiresOn!, asOfDate);
            const detail = status === "expired" ? `venceu em ${dateLabel(item.expiresOn!)}` : status === "soon" ? `vence ${days === 0 ? "hoje" : `em ${days} dias`}` : `vence em ${dateLabel(item.expiresOn!)}`;
            return <li className="min-w-0 text-sm" key={item.id}><a className="break-words underline decoration-[var(--border)] underline-offset-2 hover:text-[var(--accent)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2" href={`#library-item-${item.id}`}>{item.title}</a><span className="block text-xs text-[var(--muted)]">{detail}</span></li>;
          })}
        </ul>
      ) : <p className="mt-2 text-sm text-[var(--muted)]">Nenhuma garantia neste estado.</p>}
    </section>
  );
}

export function LibraryPanel({
  workId,
  items,
  noticeWindowDays,
  asOfDate,
  stages,
  environments,
  counterparties,
  uploadConfigured,
}: {
  workId: string;
  items: DocumentLibraryItemSnapshot[];
  noticeWindowDays: number;
  asOfDate: string;
  stages: ReferenceOption[];
  environments: ReferenceOption[];
  counterparties: ReferenceOption[];
  uploadConfigured: boolean;
}) {
  const router = useRouter();
  const hydrated = useSyncExternalStore(subscribeToNothing, getHydrationSnapshot, getServerHydrationSnapshot);
  const [categoryFilter, setCategoryFilter] = useState<LibraryCategory | "all">("all");
  const [search, setSearch] = useState("");
  const [stageFilter, setStageFilter] = useState("");
  const [environmentFilter, setEnvironmentFilter] = useState("");
  const [counterpartyFilter, setCounterpartyFilter] = useState("");
  const [tagFilter, setTagFilter] = useState("");
  const [alertWindow, setAlertWindow] = useState(String(noticeWindowDays));
  const [settingsMessage, setSettingsMessage] = useState("");
  const [settingsError, setSettingsError] = useState("");
  const [settingsPending, startSettingsTransition] = useTransition();
  const query = search.trim().toLocaleLowerCase("pt-BR");
  const normalizedTag = tagFilter.trim().toLocaleLowerCase("pt-BR");
  const visibleItems = items.filter((item) => {
    if (categoryFilter !== "all" && item.category !== categoryFilter) return false;
    if (stageFilter && item.stageId !== stageFilter) return false;
    if (environmentFilter && item.environmentId !== environmentFilter) return false;
    if (counterpartyFilter && item.counterpartyId !== counterpartyFilter) return false;
    if (normalizedTag && !item.tags.includes(normalizedTag)) return false;
    if (query && ![item.title, item.description ?? "", item.counterpartyName ?? "", item.stageName ?? "", item.environmentName ?? "", ...item.tags]
      .some((value) => value.toLocaleLowerCase("pt-BR").includes(query))) return false;
    return true;
  });
  const warranties = items.filter((item) => item.category === "warranty" && item.expiresOn);
  const alertStatus = (item: DocumentLibraryItemSnapshot) => getWarrantyAlertStatus(item, asOfDate, noticeWindowDays);
  const expiredWarranties = warranties.filter((item) => alertStatus(item) === "expired");
  const soonWarranties = warranties.filter((item) => alertStatus(item) === "soon");
  const clearWarranties = warranties.filter((item) => alertStatus(item) === "clear");
  const [selectedCategory, setSelectedCategory] = useState<LibraryCategory>("other");
  const [pendingDocumentId, setPendingDocumentId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [pending, startTransition] = useTransition();

  function submitNewItem(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    const form = event.currentTarget;
    const formData = new FormData(form);
    if (pendingDocumentId) formData.set("documentId", pendingDocumentId);
    startTransition(async () => {
      await saveLibraryItemAction(formData).then((result) => {
        if (!result.ok) {
          setPendingDocumentId(result.documentId ?? null);
          setError(result.error);
          return;
        }
        form.reset();
        setPendingDocumentId(null);
        setSelectedCategory("other");
        setNotice("Documento incluído na biblioteca.");
        router.refresh();
      }).catch(() => setError("Não foi possível salvar o documento privado."));
    });
  }

  function submitNoticeWindow(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSettingsMessage("");
    setSettingsError("");
    const formData = new FormData(event.currentTarget);
    startSettingsTransition(async () => {
      await setLibraryNoticeWindowAction(formData).then((result) => {
        if (!result.ok) {
          setSettingsError(result.error);
          return;
        }
        setSettingsMessage("Prazo de alerta atualizado.");
        router.refresh();
      }).catch(() => setSettingsError("Não foi possível salvar o prazo dos alertas."));
    });
  }

  return (
    <div className="grid gap-6" data-document-library-hydrated={hydrated}>
      {!uploadConfigured ? (
        <p className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm leading-6 text-amber-950 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100" role="status">
          O envio de arquivos está offline até configurar o verificador privado no servidor e provisionar seu hash no banco. Os arquivos já cadastrados continuam disponíveis.
        </p>
      ) : null}

      <section aria-labelledby="library-warranty-alerts-title" className="grid gap-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm sm:p-6" data-warranty-as-of={asOfDate}>
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">Garantias</p>
          <h2 className="mt-1 text-lg font-semibold" id="library-warranty-alerts-title">Alertas de vencimento</h2>
          <p className="mt-1 text-sm leading-6 text-[var(--muted)]">Avisos nesta tela para garantias vencidas ou que vencem dentro do prazo escolhido.</p>
        </div>
        <form className="grid gap-3 sm:max-w-md sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end" onSubmit={submitNoticeWindow}>
          <input name="workId" type="hidden" value={workId} />
          <label className="grid gap-1.5 text-sm font-medium" htmlFor="library-notice-window">
            Avisar antes (dias)
            <input className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-sm text-[var(--text)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]" id="library-notice-window" max="365" min="0" name="noticeWindowDays" onChange={(event) => setAlertWindow(event.currentTarget.value)} type="number" value={alertWindow} />
          </label>
          <button className="rounded-xl border border-[var(--border)] px-4 py-2.5 text-sm font-semibold disabled:opacity-50" disabled={settingsPending} type="submit">{settingsPending ? "Salvando…" : "Salvar prazo"}</button>
          {settingsError ? <p className="text-sm text-rose-700 dark:text-rose-300 sm:col-span-2" role="alert">{settingsError}</p> : null}
          {settingsMessage ? <p className="text-sm text-emerald-700 dark:text-emerald-300 sm:col-span-2" role="status">{settingsMessage}</p> : null}
        </form>
        <div className="grid gap-3 sm:grid-cols-3">
          <WarrantyStatusGroup status="expired" items={expiredWarranties} asOfDate={asOfDate} />
          <WarrantyStatusGroup status="soon" items={soonWarranties} asOfDate={asOfDate} />
          <WarrantyStatusGroup status="clear" items={clearWarranties} asOfDate={asOfDate} />
        </div>
        {warranties.length === 0 ? <p className="text-sm text-[var(--muted)]">Nenhuma garantia com data de vencimento cadastrada.</p> : null}
      </section>

      <section aria-labelledby="library-new-title" className="grid gap-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm sm:p-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">Novo documento</p>
          <h2 className="mt-1 text-lg font-semibold" id="library-new-title">Guardar na biblioteca</h2>
          <p className="mt-1 text-sm leading-6 text-[var(--muted)]">Arquivos ficam privados. Uma nova versão preserva o arquivo anterior e seu histórico.</p>
        </div>
        <form className="grid gap-4" onSubmit={submitNewItem}>
          <input name="workId" type="hidden" value={workId} />
          {pendingDocumentId ? <input name="documentId" type="hidden" value={pendingDocumentId} /> : null}
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField id="library-new-title-field" label="Título" name="title" maxLength={160} required />
            <CategoryField id="library-new-category" value={selectedCategory} onChange={setSelectedCategory} />
          </div>
          <TextField id="library-new-description" label="Observações" name="description" maxLength={1000} multiline />
          <div className="grid gap-4 sm:grid-cols-2">
            <ReferenceField id="library-new-stage" label="Etapa" name="stageId" options={stages} />
            <ReferenceField id="library-new-environment" label="Ambiente" name="environmentId" options={environments} />
            <ReferenceField id="library-new-counterparty" label="Fornecedor ou profissional" name="counterpartyId" options={counterparties} />
            <TextField id="library-new-tags" label="Etiquetas (separe por vírgula)" name="tags" maxLength={500} />
          </div>
          <DocumentDateFields prefix="library-new-dates" warranty={selectedCategory === "warranty"} />
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
            <label className="grid gap-1.5 text-sm font-medium" htmlFor="library-new-file">
              {pendingDocumentId ? "Arquivo confirmado (se necessário, selecione o mesmo arquivo para concluir)" : "Arquivo"}
              <input
                accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp"
                className="block w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-[var(--surface-soft)] file:px-3 file:py-2 file:text-sm file:font-semibold"
                disabled={!uploadConfigured || pending}
                id="library-new-file"
                name="file"
                required={uploadConfigured && !pendingDocumentId}
                type="file"
              />
              <span className="text-xs font-normal text-[var(--muted)]">PDF, JPEG, PNG ou WebP · até 15 MiB</span>
            </label>
            <button className="rounded-xl bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50" disabled={!uploadConfigured || pending} type="submit">
              {pending ? "Salvando…" : pendingDocumentId ? "Concluir associação" : "Adicionar documento"}
            </button>
          </div>
          {selectedCategory === "warranty" ? <TextField id="library-new-version-note" label="Nota da primeira versão" name="versionNote" maxLength={500} /> : <input name="versionNote" type="hidden" value="" />}
          {error ? <p className="text-sm text-rose-700 dark:text-rose-300" role="alert">{error}</p> : null}
          {notice ? <p className="text-sm text-emerald-700 dark:text-emerald-300" role="status">{notice}</p> : null}
        </form>
      </section>

      <section aria-labelledby="library-list-title" className="grid gap-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold" id="library-list-title">Documentos da obra</h2>
            <p className="mt-1 text-sm text-[var(--muted)]">{items.length} {items.length === 1 ? "registro" : "registros"}, com versões preservadas.</p>
          </div>
        </div>

        <fieldset className="grid min-w-0 gap-3 rounded-xl border border-[var(--border)] p-4 sm:grid-cols-2 lg:grid-cols-3">
          <legend className="px-1 text-sm font-semibold">Filtros da biblioteca</legend>
          <label className="grid min-w-0 gap-1.5 text-sm font-medium" htmlFor="library-search">
            Buscar
            <input className="w-full min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]" id="library-search" onChange={(event) => setSearch(event.currentTarget.value)} placeholder="Título, observação ou vínculo" type="search" value={search} />
          </label>
          <label className="grid min-w-0 gap-1.5 text-sm font-medium" htmlFor="library-category-filter">
            Categoria
            <select className="w-full min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-sm text-[var(--text)]" id="library-category-filter" onChange={(event) => setCategoryFilter(event.currentTarget.value as LibraryCategory | "all")} value={categoryFilter}>
              <option value="all">Todas</option>
              {libraryCategories.map((category) => <option key={category} value={category}>{categoryLabels[category]}</option>)}
            </select>
          </label>
          <label className="grid min-w-0 gap-1.5 text-sm font-medium" htmlFor="library-stage-filter">
            Etapa
            <select className="w-full min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-sm text-[var(--text)]" id="library-stage-filter" onChange={(event) => setStageFilter(event.currentTarget.value)} value={stageFilter}>
              <option value="">Todas</option>
              {stages.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
            </select>
          </label>
          <label className="grid min-w-0 gap-1.5 text-sm font-medium" htmlFor="library-environment-filter">
            Ambiente
            <select className="w-full min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-sm text-[var(--text)]" id="library-environment-filter" onChange={(event) => setEnvironmentFilter(event.currentTarget.value)} value={environmentFilter}>
              <option value="">Todos</option>
              {environments.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
            </select>
          </label>
          <label className="grid min-w-0 gap-1.5 text-sm font-medium" htmlFor="library-counterparty-filter">
            Fornecedor ou profissional
            <select className="w-full min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-sm text-[var(--text)]" id="library-counterparty-filter" onChange={(event) => setCounterpartyFilter(event.currentTarget.value)} value={counterpartyFilter}>
              <option value="">Todos</option>
              {counterparties.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
            </select>
          </label>
          <label className="grid min-w-0 gap-1.5 text-sm font-medium" htmlFor="library-tag-filter">
            Etiqueta
            <input className="w-full min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]" id="library-tag-filter" onChange={(event) => setTagFilter(event.currentTarget.value)} placeholder="Buscar etiqueta" type="search" value={tagFilter} />
          </label>
        </fieldset>
        <p className="text-sm text-[var(--muted)]" aria-live="polite">{visibleItems.length} {visibleItems.length === 1 ? "resultado" : "resultados"}</p>

        {visibleItems.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--border)] bg-[var(--surface)] p-8 text-center">
            <p className="font-semibold">{items.length ? "Nenhum documento corresponde aos filtros" : "A biblioteca ainda está vazia"}</p>
            <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-[var(--muted)]">Adicione plantas, contratos, comprovantes, garantias ou outros arquivos para manter o histórico organizado por obra.</p>
          </div>
        ) : (
          <div className="grid gap-4">
            {visibleItems.map((item) => (
              <LibraryItemCard key={item.id} item={item} workId={workId} uploadConfigured={uploadConfigured} stages={stages} environments={environments} counterparties={counterparties} onUpdated={() => router.refresh()} asOfDate={asOfDate} alertWindowDays={noticeWindowDays} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function LibraryItemCard({
  item,
  workId,
  uploadConfigured,
  stages,
  environments,
  counterparties,
  onUpdated,
  asOfDate,
  alertWindowDays,
}: {
  item: DocumentLibraryItemSnapshot;
  workId: string;
  uploadConfigured: boolean;
  stages: ReferenceOption[];
  environments: ReferenceOption[];
  counterparties: ReferenceOption[];
  onUpdated: () => void;
  asOfDate: string;
  alertWindowDays: number;
}) {
  const [selectedCategory, setSelectedCategory] = useState<LibraryCategory>(item.category);
  const [pendingDocumentId, setPendingDocumentId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [pending, startTransition] = useTransition();

  function submitVersion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    const form = event.currentTarget;
    const formData = new FormData(form);
    if (pendingDocumentId) formData.set("documentId", pendingDocumentId);
    startTransition(async () => {
      await appendLibraryVersionAction(formData).then((result) => {
        if (!result.ok) {
          setPendingDocumentId(result.documentId ?? null);
          setError(result.error);
          return;
        }
        form.reset();
        setPendingDocumentId(null);
        setNotice(`Versão ${result.versionNumber} incluída.`);
        onUpdated();
      }).catch(() => setError("Não foi possível salvar esta versão privada."));
    });
  }

  function submitMetadata(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    const form = event.currentTarget;
    const formData = new FormData(form);
    startTransition(async () => {
      await updateLibraryItemAction(formData).then((result) => {
        if (!result.ok) {
          setError(result.error);
          return;
        }
        setNotice("Dados atualizados.");
        onUpdated();
      }).catch(() => setError("Não foi possível atualizar os dados."));
    });
  }

  async function openVersion(documentId: string) {
    setError("");
    const result = await openLibraryDocumentAction(workId, documentId);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    window.location.assign(result.url);
  }

  const warrantyStatus = getWarrantyAlertStatus(item, asOfDate, alertWindowDays);

  return (
    <article className="grid gap-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm sm:p-6" id={`library-item-${item.id}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="truncate text-base font-semibold">{item.title}</h3>
            <span className="rounded-full bg-[var(--surface-soft)] px-2.5 py-1 text-xs font-medium text-[var(--muted)]">{categoryLabels[item.category]}</span>
          </div>
          {item.description ? <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-[var(--muted)]">{item.description}</p> : null}
          {item.category === "warranty" ? (
            <p className="mt-2 text-sm text-[var(--muted)]">
              {item.warrantyProvider ? `${item.warrantyProvider}${item.warrantyReference ? ` · ${item.warrantyReference}` : ""}` : "Garantia"}
              {item.effectiveOn || item.expiresOn ? ` · ${item.effectiveOn ? dateLabel(item.effectiveOn) : "início não informado"} – ${item.expiresOn ? dateLabel(item.expiresOn) : "sem data final"}` : ""}
            </p>
          ) : null}
          {item.category !== "warranty" && (item.effectiveOn || item.expiresOn) ? <p className="mt-2 text-sm text-[var(--muted)]">Vigência {item.effectiveOn ? dateLabel(item.effectiveOn) : "não informada"} · vencimento {item.expiresOn ? dateLabel(item.expiresOn) : "não informado"}</p> : null}
          {warrantyStatus ? <p className="mt-2 inline-flex rounded-full bg-[var(--surface-soft)] px-2.5 py-1 text-xs font-semibold" role="status">{alertLabels[warrantyStatus]}{warrantyStatus === "soon" ? ` em ${dateDaysRemaining(item.expiresOn!, asOfDate)} dias` : ""}</p> : null}
          {[item.stageName, item.environmentName, item.counterpartyName].some(Boolean) ? <p className="mt-2 text-sm text-[var(--muted)]">{[item.stageName, item.environmentName, item.counterpartyName].filter(Boolean).join(" · ")}</p> : null}
          {item.tags.length ? <ul aria-label="Etiquetas" className="mt-2 flex flex-wrap gap-1.5">{item.tags.map((tag) => <li className="rounded-full bg-[var(--surface-soft)] px-2.5 py-1 text-xs text-[var(--muted)]" key={tag}>{tag}</li>)}</ul> : null}
        </div>
        <span className="shrink-0 text-xs text-[var(--muted)]">Atualizado {timestampLabel(item.updatedAt)}</span>
      </div>

      <div className="grid gap-2">
        <h4 className="text-sm font-semibold">Histórico de versões</h4>
        <ol className="divide-y divide-[var(--border)] rounded-xl border border-[var(--border)] px-3">
          {item.versions.map((version) => (
            <li className="flex flex-wrap items-center justify-between gap-3 py-3" key={version.id}>
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">v{version.versionNumber} · {version.filename}</p>
                <p className="mt-1 text-xs text-[var(--muted)]">{timestampLabel(version.documentCreatedAt)} · {new Intl.NumberFormat("pt-BR").format(version.sizeBytes)} bytes{version.versionNote ? ` · ${version.versionNote}` : ""}</p>
              </div>
              <button className="rounded-lg border border-[var(--border)] px-3 py-2 text-sm font-semibold hover:bg-[var(--surface-soft)] disabled:opacity-50" disabled={pending} onClick={() => void openVersion(version.documentId)} type="button">Abrir arquivo</button>
            </li>
          ))}
        </ol>
      </div>

      <details className="group rounded-xl border border-[var(--border)] px-4 py-3">
        <summary className="cursor-pointer text-sm font-semibold">Editar metadados</summary>
        <form className="mt-4 grid gap-4" onSubmit={submitMetadata}>
          <input name="workId" type="hidden" value={workId} />
          <input name="itemId" type="hidden" value={item.id} />
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField id={`edit-title-${item.id}`} label="Título" name="title" value={item.title} maxLength={160} required />
            <CategoryField id={`edit-category-${item.id}`} value={selectedCategory} onChange={setSelectedCategory} />
          </div>
          <TextField id={`edit-description-${item.id}`} label="Observações" name="description" value={item.description} maxLength={1000} multiline />
          {selectedCategory !== "warranty" ? <><input name="warrantyProvider" type="hidden" value="" /><input name="warrantyReference" type="hidden" value="" /></> : null}
          <div className="grid gap-4 sm:grid-cols-2">
            <ReferenceField id={`edit-stage-${item.id}`} label="Etapa" name="stageId" value={item.stageId ?? ""} options={stages} />
            <ReferenceField id={`edit-environment-${item.id}`} label="Ambiente" name="environmentId" value={item.environmentId ?? ""} options={environments} />
            <ReferenceField id={`edit-counterparty-${item.id}`} label="Fornecedor ou profissional" name="counterpartyId" value={item.counterpartyId ?? ""} options={counterparties} />
            <TextField id={`edit-tags-${item.id}`} label="Etiquetas (separe por vírgula)" name="tags" value={item.tags.join(", ")} maxLength={500} />
          </div>
          <DocumentDateFields prefix={`edit-dates-${item.id}`} warranty={selectedCategory === "warranty"} metadata={item} />
          {item.category === "warranty" && selectedCategory !== "warranty" ? (
            <p className="text-sm text-[var(--muted)]">Ao mudar a categoria, fabricante e referência da garantia serão removidos.</p>
          ) : null}
          <button className="w-fit rounded-xl border border-[var(--border)] px-4 py-2.5 text-sm font-semibold disabled:opacity-50" disabled={pending} type="submit">Salvar dados</button>
        </form>
      </details>

      <form className="grid gap-3 rounded-xl bg-[var(--surface-soft)] p-4" onSubmit={submitVersion}>
        <input name="workId" type="hidden" value={workId} />
        <input name="itemId" type="hidden" value={item.id} />
        {pendingDocumentId ? <input name="documentId" type="hidden" value={pendingDocumentId} /> : null}
        <div>
          <h4 className="text-sm font-semibold">Adicionar nova versão</h4>
          <p className="mt-1 text-xs leading-5 text-[var(--muted)]">A versão anterior permanece no histórico e não pode ser substituída.</p>
        </div>
        <TextField id={`version-note-${item.id}`} label="Nota da versão" name="versionNote" maxLength={500} />
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
          <label className="grid gap-1.5 text-sm font-medium" htmlFor={`version-file-${item.id}`}>
            {pendingDocumentId ? "Arquivo já enviado (se necessário, selecione o mesmo arquivo)" : "Novo arquivo"}
            <input accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp" className="block w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-[var(--surface-soft)] file:px-3 file:py-2 file:text-sm file:font-semibold" disabled={!uploadConfigured || pending} id={`version-file-${item.id}`} name="file" required={uploadConfigured && !pendingDocumentId} type="file" />
          </label>
          <button className="rounded-xl border border-[var(--border)] px-4 py-2.5 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50" disabled={!uploadConfigured || pending} type="submit">{pendingDocumentId ? "Concluir associação" : "Enviar versão"}</button>
        </div>
      </form>
      {error ? <p className="text-sm text-rose-700 dark:text-rose-300" role="alert">{error}</p> : null}
      {notice ? <p className="text-sm text-emerald-700 dark:text-emerald-300" role="status">{notice}</p> : null}
    </article>
  );
}
