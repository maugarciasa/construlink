"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  getCostReferenceSourceUrlAction,
  importCostReferenceAction,
  listCostReferenceDataAction,
  listCostReferenceItemsAction,
  previewCostReferenceAction,
  type ReferenceDataset,
  type ReferenceItem,
  type ReferenceVersion,
} from "./actions";
import type { ReferencePreviewActionResult } from "./actions";

const states = [
  ["AC", "Acre"], ["AL", "Alagoas"], ["AP", "Amapá"], ["AM", "Amazonas"], ["BA", "Bahia"],
  ["CE", "Ceará"], ["DF", "Distrito Federal"], ["ES", "Espírito Santo"], ["GO", "Goiás"],
  ["MA", "Maranhão"], ["MT", "Mato Grosso"], ["MS", "Mato Grosso do Sul"], ["MG", "Minas Gerais"],
  ["PA", "Pará"], ["PB", "Paraíba"], ["PR", "Paraná"], ["PE", "Pernambuco"], ["PI", "Piauí"],
  ["RJ", "Rio de Janeiro"], ["RN", "Rio Grande do Norte"], ["RS", "Rio Grande do Sul"],
  ["RO", "Rondônia"], ["RR", "Roraima"], ["SC", "Santa Catarina"], ["SP", "São Paulo"],
  ["SE", "Sergipe"], ["TO", "Tocantins"],
] as const;

function formatCents(cents: string): string {
  const digits = cents.padStart(3, "0");
  const whole = digits.slice(0, -2).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return "R$ " + whole + "," + digits.slice(-2);
}

function formatMonth(value: string): string {
  const match = /^(\d{4})-(\d{2})/.exec(value);
  return match ? match[2] + "/" + match[1] : value;
}

function digestHex(value: string): string {
  return value.replace(/^\\x/i, "");
}

export function ReferenceImporter({ workId }: { workId: string }) {
  const formRef = useRef<HTMLFormElement>(null);
  const [datasets, setDatasets] = useState<ReferenceDataset[]>([]);
  const [versions, setVersions] = useState<ReferenceVersion[]>([]);
  const [datasetId, setDatasetId] = useState("");
  const [datasetName, setDatasetName] = useState("");
  const [kind, setKind] = useState<"sinapi" | "cub">("sinapi");
  const [preview, setPreview] = useState<ReferencePreviewActionResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [busyAction, setBusyAction] = useState<"preview" | "import" | null>(null);
  const [worksheetName, setWorksheetName] = useState("");
  const [worksheetNames, setWorksheetNames] = useState<string[]>([]);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [historyError, setHistoryError] = useState("");
  const [selectedVersionId, setSelectedVersionId] = useState("");
  const [storedItems, setStoredItems] = useState<ReferenceItem[]>([]);
  const [itemsHasMore, setItemsHasMore] = useState(false);
  const [itemsBusy, setItemsBusy] = useState(false);
  const [itemsError, setItemsError] = useState("");
  const [itemSearch, setItemSearch] = useState("");
  const [itemsQuery, setItemsQuery] = useState("");
  const itemRequestRef = useRef(0);

  async function refreshHistory() {
    const data = await listCostReferenceDataAction(workId);
    if (!data.ok) {
      setHistoryError("Não foi possível carregar as versões desta obra.");
      return;
    }
    setDatasets(data.datasets);
    setVersions(data.versions);
    setHistoryError("");
  }

  useEffect(() => {
    let cancelled = false;
    async function loadHistory() {
      try {
        const data = await listCostReferenceDataAction(workId);
        if (cancelled) return;
        if (!data.ok) {
          setHistoryError("Não foi possível carregar as versões desta obra.");
          return;
        }
        setDatasets(data.datasets);
        setVersions(data.versions);
        setHistoryError("");
      } catch {
        if (!cancelled) setHistoryError("Não foi possível carregar as versões desta obra.");
      }
    }
    void loadHistory();
    return () => { cancelled = true; };
  }, [workId]);

  async function previewFile() {
    if (!formRef.current) return;
    setError("");
    setNotice("");
    setBusy(true);
    setBusyAction("preview");
    try {
      const result = await previewCostReferenceAction(new FormData(formRef.current));
      setPreview(result);
      setWorksheetNames(result.worksheetNames);
      if (result.selectedWorksheet) setWorksheetName(result.selectedWorksheet);
      if (result.ok) setNotice("Arquivo validado. Confira os dados e confirme a importação.");
    } catch {
      setPreview(null);
      setWorksheetNames([]);
      setError("Não foi possível pré-visualizar o arquivo.");
    } finally {
      setBusy(false);
      setBusyAction(null);
    }
  }

  async function importFile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!preview?.ok || !formRef.current) {
      setError("Pré-visualize e corrija o arquivo antes de importar.");
      return;
    }
    setError("");
    setNotice("");
    setBusy(true);
    setBusyAction("import");
    try {
      const result = await importCostReferenceAction(new FormData(formRef.current));
      if (!result.ok || !result.version) {
        setError(result.error ?? "Não foi possível importar a versão.");
        return;
      }
      setNotice(result.version.itemCount.toLocaleString("pt-BR") + (result.version.reused
        ? " itens já constavam desta versão. O orçamento não foi alterado."
        : " itens importados. O orçamento não foi alterado."));
      setPreview(null);
      setWorksheetNames([]);
      formRef.current.reset();
      setDatasetId("");
      setDatasetName("");
      setKind("sinapi");
      setWorksheetName("");
      await refreshHistory();
    } catch {
      setError("A importação não foi concluída. Confira o histórico antes de tentar novamente.");
    } finally {
      setBusy(false);
      setBusyAction(null);
    }
  }

  function chooseDataset(value: string) {
    setDatasetId(value);
    const dataset = datasets.find((candidate) => candidate.id === value);
    if (!dataset) {
      setDatasetName("");
      setKind("sinapi");
      return;
    }
    setDatasetName(dataset.name);
    setKind(dataset.kind);
  }

  async function downloadSource(versionId: string) {
    const url = await getCostReferenceSourceUrlAction(workId, versionId);
    if (!url) {
      setError("Não foi possível abrir o arquivo privado.");
      return;
    }
    window.location.assign(url);
  }

  async function showStoredItems(versionId: string, offset = 0, query = itemsQuery) {
    const requestId = ++itemRequestRef.current;
    setItemsBusy(true);
    setItemsError("");
    if (offset === 0) {
      setSelectedVersionId(versionId);
      setItemsQuery(query.trim());
      setStoredItems([]);
      setItemsHasMore(false);
    }
    try {
      const result = await listCostReferenceItemsAction(workId, versionId, offset, query);
      if (requestId !== itemRequestRef.current) return;
      if (!result.ok) {
        setItemsError("Não foi possível consultar os itens desta versão.");
        return;
      }
      setStoredItems((current) => offset === 0 ? result.items : [...current, ...result.items]);
      setItemsHasMore(result.hasMore);
    } catch {
      if (requestId === itemRequestRef.current) setItemsError("Não foi possível consultar os itens desta versão.");
    } finally {
      if (requestId === itemRequestRef.current) setItemsBusy(false);
    }
  }

  const sample = preview?.sample.slice(0, 10) ?? [];
  const selectedExistingDataset = Boolean(datasetId);

  return (
    <div className="grid gap-8">
      <section className="grid gap-4">
        <div>
          <h2 className="text-xl font-semibold">Importar referência de custos</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Importe arquivo obtido por você. Uma nova versão não altera orçamento nem lançamentos financeiros.
          </p>
        </div>
        <form ref={formRef} className="grid gap-4" onSubmit={importFile}>
          <input type="hidden" name="workId" value={workId} />
          <input type="hidden" name="datasetId" value={datasetId} />
          <input type="hidden" name="kind" value={kind} />
          <input type="hidden" name="sha256Hex" value={preview?.sha256Hex ?? ""} />

          <label className="grid gap-1" htmlFor="reference-dataset">
            <span>Base</span>
            <select
              className="ui-input"
              id="reference-dataset"
              value={datasetId}
              onChange={(event) => chooseDataset(event.target.value)}
            >
              <option value="">Criar nova base</option>
              {datasets.map((dataset) => (
                <option key={dataset.id} value={dataset.id}>
                  {dataset.kind === "sinapi" ? "SINAPI" : "CUB"} · {dataset.name}
                </option>
              ))}
            </select>
          </label>

          <label className="grid gap-1" htmlFor="reference-dataset-name">
            <span>Nome da base</span>
            <input
              className="ui-input"
              id="reference-dataset-name"
              name="datasetName"
              maxLength={120}
              value={datasetName}
              onChange={(event) => setDatasetName(event.target.value)}
              readOnly={selectedExistingDataset}
              required
            />
          </label>

          <label className="grid gap-1" htmlFor="reference-kind">
            <span>Fonte de custos</span>
            <select
              className="ui-input"
              id="reference-kind"
              name="kindDisplay"
              value={kind}
              onChange={(event) => setKind(event.target.value as "sinapi" | "cub")}
              disabled={selectedExistingDataset}
            >
              <option value="sinapi">SINAPI</option>
              <option value="cub">CUB informado por mim</option>
            </select>
          </label>

          <label className="grid gap-1" htmlFor="reference-version">
            <span>Identificação da versão</span>
            <input className="ui-input" id="reference-version" name="versionLabel" maxLength={64} placeholder="2026-09" required />
          </label>

          <label className="grid gap-1" htmlFor="reference-title">
            <span>Título da publicação</span>
            <input className="ui-input" id="reference-title" name="sourceTitle" maxLength={180} required />
          </label>

          <label className="grid gap-1" htmlFor="reference-publisher">
            <span>Órgão ou fonte informada</span>
            <input className="ui-input" id="reference-publisher" name="sourcePublisher" maxLength={120} required />
          </label>

          <label className="grid gap-1" htmlFor="reference-license-evidence">
            <span>Base de acesso ou licença informada</span>
            <input
              className="ui-input"
              id="reference-license-evidence"
              name="licenseEvidence"
              maxLength={300}
              placeholder="Ex.: arquivo público da CAIXA ou dados CUB fornecidos com autorização"
              required
            />
            <span className="text-sm text-muted-foreground">
              Registre como obteve o arquivo. Esta informação é declarada por você e não é verificada pelo sistema.
            </span>
          </label>

          <label className="grid gap-1" htmlFor="reference-url">
            <span>Endereço HTTPS da publicação <span className="text-muted-foreground">(opcional)</span></span>
            <input className="ui-input" id="reference-url" name="sourceUrl" type="url" placeholder="https://" />
          </label>

          <div className="grid gap-4 sm:grid-cols-3">
            <label className="grid gap-1" htmlFor="reference-competence">
              <span>Competência</span>
              <input className="ui-input" id="reference-competence" name="competence" type="month" required />
            </label>
            <label className="grid gap-1" htmlFor="reference-region">
              <span>UF</span>
              <select
                className="ui-input"
                id="reference-region"
                name="regionCode"
                defaultValue="SP"
                required
                onChange={() => setPreview(null)}
              >
                {states.map(([code, name]) => <option key={code} value={code}>{code} · {name}</option>)}
              </select>
            </label>
            <label className="grid gap-1" htmlFor="reference-desonerated">
              <span>Com desoneração</span>
              <select
                className="ui-input"
                id="reference-desonerated"
                name="desonerated"
                defaultValue="false"
                required
                onChange={() => setPreview(null)}
              >
                <option value="false">Não</option>
                <option value="true">Sim</option>
              </select>
            </label>
          </div>

          <label className="grid gap-1" htmlFor="reference-source-file">
            <span>Arquivo fonte</span>
            <input
              accept=".csv,.xlsx"
              className="ui-input"
              id="reference-source-file"
              name="sourceFile"
              type="file"
              required
              onChange={() => {
                setPreview(null);
                setWorksheetNames([]);
                setWorksheetName("");
              }}
            />
            <span className="text-sm text-muted-foreground">
              CSV UTF-8 até 4 MiB ou XLSX até 15 MiB. A CAIXA publica SINAPI em planilhas com preços por UF; selecione a UF e a aba correspondente.
              XLSX que não usa esse formato precisa ter código, descrição, unidade e preço unitário. CSV usa formato brasileiro, como 1.234,56.
            </span>
          </label>

          {worksheetNames.length ? (
            <label className="grid gap-1" htmlFor="reference-worksheet">
              <span>Planilha do XLSX</span>
              <select
                className="ui-input"
                id="reference-worksheet"
                name="worksheetName"
                value={worksheetName}
                onChange={(event) => {
                  setWorksheetName(event.target.value);
                  setPreview(null);
                }}
                required
              >
                <option value="">Selecione uma planilha</option>
                {worksheetNames.map((name) => <option key={name} value={name}>{name}</option>)}
              </select>
            </label>
          ) : (
            <input type="hidden" name="worksheetName" value={worksheetName} />
          )}

          {kind === "cub" ? (
            <p className="rounded border p-3 text-sm">
              CUB fica identificado como dado fornecido por você. O sistema não consulta nem completa preços automaticamente.
            </p>
          ) : null}

          {preview?.errors.length ? (
            <div className="rounded border border-destructive/40 p-3" role="alert">
              <p className="font-medium">O arquivo precisa de ajustes.</p>
              <ul className="mt-2 list-inside list-disc text-sm">
                {preview.errors.slice(0, 8).map((issue, index) => (
                  <li key={index}>Linha {issue.row}: {issue.message}</li>
                ))}
              </ul>
            </div>
          ) : null}

          {preview?.ok ? (
            <div className="grid gap-3 rounded border p-4" aria-live="polite">
              <p className="font-medium">{preview.itemCount.toLocaleString("pt-BR")} itens validados</p>
              {preview.unpricedRowCount > 0 ? (
                <p className="text-sm text-muted-foreground">
                  {preview.unpricedRowCount.toLocaleString("pt-BR")} linhas sem preço positivo foram excluídas. Elas não entram como custo ou estimativa.
                </p>
              ) : null}
              <p className="break-all text-xs text-muted-foreground">SHA-256: {preview.sha256Hex}</p>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[38rem] text-left text-sm">
                  <thead><tr className="border-b">
                    <th className="py-2 pr-3">Código</th><th className="py-2 pr-3">Descrição</th>
                    <th className="py-2 pr-3">Unidade</th><th className="py-2 text-right">Preço unitário</th>
                  </tr></thead>
                  <tbody>
                    {sample.map((item) => (
                      <tr className="border-b last:border-0" key={item.code}>
                        <td className="py-2 pr-3">{item.code}</td><td className="py-2 pr-3">{item.description}</td>
                        <td className="py-2 pr-3">{item.unit}</td><td className="py-2 text-right tabular-nums">{formatCents(item.unitPriceCents)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {preview.itemCount > sample.length ? <p className="text-sm text-muted-foreground">Exibindo {sample.length} itens; todos serão validados antes da gravação.</p> : null}
            </div>
          ) : null}

          {error ? <p role="alert">{error}</p> : null}
          {notice ? <p role="status">{notice}</p> : null}
          <div className="flex flex-wrap gap-3">
            <button className="w-fit rounded border px-4 py-2 disabled:opacity-60" type="button" onClick={() => void previewFile()} disabled={busy}>
              {busyAction === "preview" ? "Validando…" : "Pré-visualizar"}
            </button>
            <button className="w-fit rounded bg-slate-900 px-4 py-2 text-white disabled:opacity-60" type="submit" disabled={busy || !preview?.ok}>
              {busyAction === "import" ? "Importando…" : "Confirmar importação"}
            </button>
          </div>
        </form>
      </section>

      <section className="grid gap-3">
        <div>
          <h2 className="text-xl font-semibold">Versões importadas</h2>
          <p className="mt-1 text-sm text-muted-foreground">Cada importação é um retrato imutável da fonte, região e competência.</p>
        </div>
        {historyError ? <p role="alert">{historyError}</p> : null}
        {versions.length === 0 ? <p className="rounded border p-4">Nenhuma versão de SINAPI ou CUB foi importada nesta obra.</p> : (
          <div className="overflow-x-auto rounded border">
            <table className="w-full min-w-[54rem] text-left text-sm">
              <thead><tr className="border-b">
                <th className="px-3 py-2">Base e versão</th><th className="px-3 py-2">Competência</th>
                <th className="px-3 py-2">UF</th><th className="px-3 py-2">Itens</th>
                <th className="px-3 py-2">Arquivo e hash</th><th className="px-3 py-2">Fonte</th>
              </tr></thead>
              <tbody>
                {versions.map((version) => {
                  const dataset = datasets.find((item) => item.id === version.dataset_id);
                  return (
                    <tr className="border-b last:border-0" key={version.id}>
                      <td className="px-3 py-3">
                        <span className="font-medium">{version.kind === "sinapi" ? "SINAPI" : "CUB · informado por você"}</span>
                        <span className="block text-muted-foreground">{dataset?.name} · {version.version_label}{version.desonerated ? " · desonerado" : ""}</span>
                      </td>
                      <td className="px-3 py-3">{formatMonth(version.competence)}</td>
                      <td className="px-3 py-3">{version.region_code}</td>
                      <td className="px-3 py-3 tabular-nums">{version.item_count.toLocaleString("pt-BR")}</td>
                      <td className="px-3 py-3">
                        <span>{version.source_filename}</span>
                        {version.source_worksheet_name ? <span className="block text-xs text-muted-foreground">Planilha: {version.source_worksheet_name}</span> : null}
                        <span className="block font-mono text-xs text-muted-foreground">{digestHex(version.source_sha256).slice(0, 16)}…</span>
                        <button className="mt-1 text-xs underline" type="button" onClick={() => void downloadSource(version.id)}>Baixar arquivo</button>
                        <button className="mt-1 block text-xs underline" type="button" onClick={() => { setItemSearch(""); void showStoredItems(version.id, 0, ""); }}>Consultar itens</button>
                      </td>
                      <td className="px-3 py-3">
                        {version.source_publisher}
                        <span className="block text-muted-foreground">{version.source_title}</span>
                        <span className="block text-xs text-muted-foreground">Acesso/licença: {version.license_evidence}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {selectedVersionId ? (
        <section className="grid gap-3" aria-label="Itens da versão importada">
          <h2 className="text-xl font-semibold">Itens da versão importada</h2>
          <p className="text-sm text-muted-foreground">Valores armazenados na versão selecionada; a consulta não altera o orçamento.</p>
          <form className="flex flex-wrap gap-2" onSubmit={(event) => { event.preventDefault(); void showStoredItems(selectedVersionId, 0, itemSearch); }}>
            <label className="sr-only" htmlFor="reference-item-search">Buscar itens por código ou descrição</label>
            <input className="ui-input min-w-64 flex-1" id="reference-item-search" maxLength={120} value={itemSearch} onChange={(event) => setItemSearch(event.target.value)} placeholder="Código ou descrição" />
            <button className="rounded border px-4 py-2 disabled:opacity-60" type="submit" disabled={itemsBusy}>Buscar</button>
          </form>
          {itemsError ? <p role="alert">{itemsError}</p> : null}
          <div className="overflow-x-auto rounded border">
            <table className="w-full min-w-[38rem] text-left text-sm">
              <thead><tr className="border-b">
                <th className="px-3 py-2">Código</th><th className="px-3 py-2">Descrição</th>
                <th className="px-3 py-2">Unidade</th><th className="px-3 py-2 text-right">Preço unitário</th>
              </tr></thead>
              <tbody>{storedItems.map((item) => (
                <tr className="border-b last:border-0" key={item.id}>
                  <td className="px-3 py-2">{item.code}</td><td className="px-3 py-2">{item.description}</td>
                  <td className="px-3 py-2">{item.unit}</td><td className="px-3 py-2 text-right tabular-nums">{formatCents(item.unitPriceCents)}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          {storedItems.length === 0 && !itemsBusy && !itemsError ? <p className="text-sm text-muted-foreground">Nenhum item encontrado para esta busca.</p> : null}
          {itemsHasMore ? <button className="w-fit rounded border px-4 py-2 disabled:opacity-60" type="button" disabled={itemsBusy} onClick={() => void showStoredItems(selectedVersionId, storedItems.length, itemsQuery)}>Carregar mais itens</button> : null}
        </section>
      ) : null}
    </div>
  );
}
