import Link from "next/link";
import { notFound } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { formatCents, formatCivilDate } from "@/modules/dashboard/format";
import { fetchFinancialActivity } from "@/modules/finance/activity";
import { fetchFinancialSummary } from "@/modules/dashboard/summary";
import { fetchFinancialCostDimensions } from "@/modules/reports/cost-dimensions";
import { parseReportFilters } from "@/modules/reports/filters";
import { getReportMetrics, reportCostDomainLabels, reportCostDomains } from "@/modules/reports/metrics";
import "@/modules/reports/reports.css";

type Search = Record<string, string | string[] | undefined>;
const filterKeys = ["from", "to", "counterpartyId", "categoryId", "stageId", "environmentId"] as const;

function readFilters(search: Search) {
  const params = new URLSearchParams();
  for (const key of filterKeys) {
    const value = search[key];
    for (const item of Array.isArray(value) ? value : value ? [value] : []) params.append(key, item);
  }
  return parseReportFilters(params);
}

function buildQuery(filters: Record<string, string | undefined>, format: "pdf" | "xlsx" | "csv") {
  const params = new URLSearchParams({ formato: format });
  for (const key of filterKeys) if (filters[key]) params.set(key, filters[key]!);
  return params.toString();
}

const eventLabels = {
  record_expense: "Despesa", confirm_commitment: "Compromisso", create_obligation: "Obrigação",
  recognize: "Recebimento", pay: "Pagamento", advance: "Adiantamento", apply_credit: "Crédito aplicado",
  adjust: "Ajuste", cancel: "Cancelamento", return: "Devolução", refund: "Reembolso", reverse: "Estorno",
  transfer: "Transferência", fund: "Aporte", draw_loan: "Liberação de financiamento", repay_loan: "Amortização",
} as const;

export default async function ReportsPage({ params, searchParams }: { params: Promise<{ workId: string }>; searchParams: Promise<Search> }) {
  const [{ workId }, query] = await Promise.all([params, searchParams]);
  const parsedFilters = readFilters(query);
  const supabase = await createSupabaseServerClient();
  const { data: work, error } = await supabase.from("works").select("id,name").eq("id", workId).maybeSingle();
  if (error || !work) notFound();
  if (!parsedFilters.success) {
    return <section className="reports-page" role="alert"><h1>Filtros inválidos</h1><p>Revise as datas e dimensões selecionadas.</p></section>;
  }

  let summary;
  let events;
  let costDimensions;
  try {
    [summary, events, costDimensions] = await Promise.all([
      fetchFinancialSummary(supabase, work.id),
      fetchFinancialActivity(supabase, work.id, { ...parsedFilters.data, limit: 100, offset: 0 }),
      fetchFinancialCostDimensions(supabase, work.id, parsedFilters.data),
    ]);
  } catch {
    return <section className="reports-page" role="alert"><h1>Relatórios indisponíveis</h1><p>Não foi possível consultar os indicadores financeiros. Nenhum lançamento foi alterado.</p></section>;
  }
  const [counterparties, categories, stages, environments] = await Promise.all([
    supabase.from("counterparties").select("id,name").eq("work_id", work.id).is("archived_at", null).order("name"),
    supabase.from("categories").select("id,name").eq("work_id", work.id).is("archived_at", null).order("sort_order"),
    supabase.from("stages").select("id,name").eq("work_id", work.id).is("archived_at", null).order("sort_order"),
    supabase.from("environments").select("id,name").eq("work_id", work.id).is("archived_at", null).order("sort_order"),
  ]);
  const filters = parsedFilters.data;
  const downloadBase = "/api/obras/" + work.id + "/relatorios";

  return (
    <div className="reports-page">
      <nav aria-label="Navegação da obra" className="reports-breadcrumb"><Link href={"/obras/" + work.id}>{work.name}</Link><span aria-hidden="true">/</span><span aria-current="page">Relatórios</span></nav>
      <header className="reports-header">
        <div><span className="reports-eyebrow">Visão consolidada</span><h1>Relatórios financeiros</h1><p>Os filtros refinam eventos e recortes por etapa/ambiente. Indicadores principais seguem o snapshot. Dimensões usam a classificação atual; pagamentos não repetem custos.</p></div>
        <div className="reports-actions">
          <a className="ui-button ui-button-secondary" href={downloadBase + "?" + buildQuery(filters, "pdf")}>Baixar PDF</a>
          <a className="ui-button ui-button-primary" href={downloadBase + "?" + buildQuery(filters, "xlsx")}>Baixar XLSX</a>
          <a className="ui-button ui-button-secondary" href={downloadBase + "?" + buildQuery(filters, "csv")}>Baixar CSV</a>
        </div>
      </header>

      <section aria-labelledby="report-metrics-title" className="reports-panel">
        <div className="reports-section-heading"><div><span className="reports-eyebrow">Snapshot em {formatCivilDate(summary.asOf)}</span><h2 id="report-metrics-title">Indicadores da obra</h2></div></div>
        <div className="reports-metrics">
          {getReportMetrics(summary).map((metric) => <article className="reports-metric" key={metric.label}>
            <span>{metric.label}</span><strong>{metric.cents === null ? metric.unavailable ?? "Sem dados" : formatCents(metric.cents)}</strong>
          </article>)}
        </div>
      </section>

      <section aria-labelledby="report-domains-title" className="reports-panel">
        <div className="reports-section-heading"><div><span className="reports-eyebrow">Investimento consolidado</span><h2 id="report-domains-title">Orçamento e custos por finalidade</h2><p>Terreno, documentação e financiamento ficam separados do custo da construção.</p></div></div>
        <div className="reports-table-wrap"><table className="reports-domain-table"><thead><tr><th>Finalidade</th><th>Orçamento inicial</th><th>Orçamento vigente</th><th>Custo reconhecido</th><th>Compromisso aberto</th></tr></thead><tbody>{reportCostDomains.map((domain) => <tr key={domain}>
          <th scope="row">{reportCostDomainLabels[domain]}</th>
          <td>{summary.budgetInitial ? formatCents(summary.budgetInitial[domain]) : "—"}</td>
          <td>{summary.budgetCurrent ? formatCents(summary.budgetCurrent[domain]) : "—"}</td>
          <td>{formatCents(summary.recognized[domain])}</td>
          <td>{formatCents(summary.commitmentOpen[domain])}</td>
        </tr>)}</tbody></table></div>
      </section>

      <section aria-labelledby="report-stages-title" className="reports-panel">
        <div className="reports-section-heading"><div><span className="reports-eyebrow">Custo reconhecido da construção</span><h2 id="report-stages-title">Gastos por etapa</h2><p>Etapa atual do item. Custos sem vínculo aparecem como “Sem etapa”.</p></div></div>
        {costDimensions.stages.length ? <div className="reports-table-wrap"><table className="reports-table"><thead><tr><th>Etapa</th><th>Custo reconhecido</th></tr></thead><tbody>{costDimensions.stages.map((row) => <tr key={row.id ?? "unassigned"}><th scope="row">{row.name}</th><td>{formatCents(row.recognizedCents)}</td></tr>)}</tbody></table></div> : <div className="reports-empty"><strong>Sem custos reconhecidos por etapa</strong><p>Itens sem reconhecimento não entram neste recorte.</p></div>}
      </section>

      <section aria-labelledby="report-environments-title" className="reports-panel">
        <div className="reports-section-heading"><div><span className="reports-eyebrow">Custo reconhecido da construção</span><h2 id="report-environments-title">Gastos por ambiente</h2><p>Ambiente atual do item. Custos sem vínculo aparecem como “Sem ambiente”.</p></div></div>
        {costDimensions.environments.length ? <div className="reports-table-wrap"><table className="reports-table"><thead><tr><th>Ambiente</th><th>Custo reconhecido</th></tr></thead><tbody>{costDimensions.environments.map((row) => <tr key={row.id ?? "unassigned"}><th scope="row">{row.name}</th><td>{formatCents(row.recognizedCents)}</td></tr>)}</tbody></table></div> : <div className="reports-empty"><strong>Sem custos reconhecidos por ambiente</strong><p>Itens sem reconhecimento não entram neste recorte.</p></div>}
      </section>

      <section aria-labelledby="report-events-title" className="reports-panel">
        <div className="reports-section-heading"><div><span className="reports-eyebrow">Livro financeiro</span><h2 id="report-events-title">Eventos filtrados</h2><p>A prévia lista até 100 eventos. Downloads reúnem até 5.000 e sinalizam quando atingem esse limite.</p></div></div>
        <form className="reports-filters" method="get">
          <label><span>De</span><input className="ui-input" defaultValue={filters.from} name="from" type="date" /></label>
          <label><span>Até</span><input className="ui-input" defaultValue={filters.to} name="to" type="date" /></label>
          <label><span>Fornecedor ou profissional</span><select className="ui-input" defaultValue={filters.counterpartyId ?? ""} name="counterpartyId"><option value="">Todos</option>{(counterparties.data ?? []).map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
          <label><span>Categoria</span><select className="ui-input" defaultValue={filters.categoryId ?? ""} name="categoryId"><option value="">Todas</option>{(categories.data ?? []).map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
          <label><span>Etapa</span><select className="ui-input" defaultValue={filters.stageId ?? ""} name="stageId"><option value="">Todas</option>{(stages.data ?? []).map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
          <label><span>Ambiente</span><select className="ui-input" defaultValue={filters.environmentId ?? ""} name="environmentId"><option value="">Todos</option>{(environments.data ?? []).map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
          <button className="ui-button ui-button-secondary" type="submit">Aplicar filtros</button>
          <Link className="ui-button ui-button-secondary" href={"/obras/" + work.id + "/relatorios"}>Limpar filtros</Link>
        </form>
        {events.length ? <div className="reports-table-wrap"><table className="reports-table"><thead><tr><th>Data</th><th>Evento</th><th>Descrição</th><th>Fornecedor ou profissional</th><th>Compromisso</th><th>Custo</th><th>Pago</th><th>Caixa</th></tr></thead><tbody>{events.map((event) => <tr key={event.eventId}>
          <td>{formatCivilDate(event.occurredOn)}</td><td>{eventLabels[event.type]}</td><td>{event.description}</td><td>{event.counterparty ?? "—"}</td>
          <td>{formatCents(event.commitmentCents)}</td><td>{formatCents(event.recognizedCents)}</td><td>{formatCents(event.paidCents)}</td><td>{formatCents(event.cashCents)}</td>
        </tr>)}</tbody></table></div> : <div className="reports-empty"><strong>Nenhum evento neste filtro</strong><p>Amplie o período ou remova dimensões para consultar outros lançamentos.</p></div>}
      </section>
    </div>
  );
}
