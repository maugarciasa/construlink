import Link from "next/link";
import { notFound } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { formatCents, formatCivilDate } from "@/modules/dashboard/format";
import { parseReportFilters } from "@/modules/reports/filters";
import { getReportMetrics, reportCostDomainLabels, reportCostDomains } from "@/modules/reports/metrics";
import { fetchFinancialReportSnapshot } from "@/modules/reports/snapshot";
import { getReportDimensionFilterNotice, type ReportCounterparties, type ReportFilters } from "@/modules/reports/types";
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

function buildQuery(filters: ReportFilters, format: "pdf" | "xlsx" | "csv") {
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

function CounterpartyTable({ title, data, showSpecialty = false }: { title: string; data: ReportCounterparties; showSpecialty?: boolean }) {
  return (
    <section aria-label={title} className="reports-panel">
      <div className="reports-section-heading">
        <div>
          <span className="reports-eyebrow">{data.count} {showSpecialty ? "profissionais" : "fornecedores"}</span>
          <h2>{title}</h2>
          <p>Total por contraparte. Pagamentos liquidados e saídas de caixa são métricas separadas.</p>
        </div>
      </div>
      <div className="reports-table-wrap"><table className="reports-table reports-counterparty-table">
        <thead><tr><th>Nome</th>{showSpecialty && <th>Especialidade</th>}<th>Custo reconhecido</th><th>Compromisso</th><th>A pagar</th><th>Pago</th><th>Caixa</th></tr></thead>
        <tbody>{data.rows.map((row) => <tr key={row.counterpartyId}>
          <th scope="row">{row.name}</th>{showSpecialty && <td>{row.specialty ?? "—"}</td>}
          <td>{formatCents(row.recognizedCents)}</td><td>{formatCents(row.commitmentCents)}</td>
          <td>{formatCents(row.payableCents)}</td><td>{formatCents(row.paidCents)}</td><td>{formatCents(row.cashCents)}</td>
        </tr>)}</tbody>
        <tfoot><tr><th scope="row" colSpan={showSpecialty ? 2 : 1}>Total</th>
          <td>{formatCents(data.recognizedCents)}</td><td>{formatCents(data.commitmentCents)}</td>
          <td>{formatCents(data.payableCents)}</td><td>{formatCents(data.paidCents)}</td><td>{formatCents(data.cashCents)}</td>
        </tr></tfoot>
      </table></div>
      {data.truncated && <p className="reports-limit" role="status">Exibindo as primeiras 1.000 linhas. O total inclui todas as contrapartes; use filtros para reduzir o recorte.</p>}
    </section>
  );
}

export default async function ReportsPage({ params, searchParams }: { params: Promise<{ workId: string }>; searchParams: Promise<Search> }) {
  const [{ workId }, query] = await Promise.all([params, searchParams]);
  const parsedFilters = readFilters(query);
  if (!parsedFilters.success) {
    return <section className="reports-page" role="alert"><h1>Filtros inválidos</h1><p>Revise as datas e dimensões selecionadas.</p></section>;
  }

  const supabase = await createSupabaseServerClient();
  let report;
  try {
    report = await fetchFinancialReportSnapshot(supabase, workId, parsedFilters.data);
  } catch (error) {
    const code = error && typeof error === "object" && "code" in error ? String(error.code) : "";
    if (code === "42501") notFound();
    return <section className="reports-page" role="alert"><h1>Relatórios indisponíveis</h1><p>Não foi possível consultar o snapshot financeiro. Nenhum lançamento foi alterado.</p></section>;
  }

  const [counterparties, categories, stages, environments] = await Promise.all([
    supabase.from("counterparties").select("id,name").eq("work_id", report.work.id).is("archived_at", null).order("name"),
    supabase.from("categories").select("id,name").eq("work_id", report.work.id).is("archived_at", null).order("sort_order"),
    supabase.from("stages").select("id,name").eq("work_id", report.work.id).is("archived_at", null).order("sort_order"),
    supabase.from("environments").select("id,name").eq("work_id", report.work.id).is("archived_at", null).order("sort_order"),
  ]);
  const { work, summary, costDimensions, filters, events, payables, suppliers, professionals } = report;
  const dimensionFilterNotice = getReportDimensionFilterNotice(report);
  const downloadBase = "/api/obras/" + work.id + "/relatorios";
  const previewEvents = events.slice(0, 100);

  return (
    <div className="reports-page">
      <nav aria-label="Navegação da obra" className="reports-breadcrumb"><Link href={"/obras/" + work.id}>{work.name}</Link><span aria-hidden="true">/</span><span aria-current="page">Relatórios</span></nav>
      <header className="reports-header">
        <div><span className="reports-eyebrow">Snapshot {formatCivilDate(summary.asOf)} · versão {report.templateVersion}</span><h1>Relatórios financeiros</h1><p>Gerado {new Date(report.generatedAt).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}. Custos reconhecidos, obrigações e saídas de caixa aparecem separados; filtros de evento usam a data do lançamento e contas a pagar usam o vencimento.</p></div>
        <div className="reports-actions">
          <a className="ui-button ui-button-secondary" href={downloadBase + "?" + buildQuery(filters, "pdf")}>Baixar PDF</a>
          <a className="ui-button ui-button-primary" href={downloadBase + "?" + buildQuery(filters, "xlsx")}>Baixar XLSX</a>
          <a className="ui-button ui-button-secondary" href={downloadBase + "?" + buildQuery(filters, "csv")}>Baixar CSV</a>
        </div>
      </header>

      {dimensionFilterNotice && <p className="reports-limit" role="note">{dimensionFilterNotice}</p>}

      <section aria-labelledby="report-metrics-title" className="reports-panel">
        <div className="reports-section-heading"><div><span className="reports-eyebrow">Data financeira de referência {formatCivilDate(summary.asOf)}</span><h2 id="report-metrics-title">Indicadores da obra</h2></div></div>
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
        <div className="reports-section-heading"><div><span className="reports-eyebrow">Custo reconhecido da construção</span><h2 id="report-stages-title">Gastos por etapa</h2><p>Classificação atual do item. Custos sem vínculo aparecem como “Sem etapa”.</p></div></div>
        {costDimensions.stages.length ? <div className="reports-table-wrap"><table className="reports-table"><thead><tr><th>Etapa</th><th>Custo reconhecido</th></tr></thead><tbody>{costDimensions.stages.map((row) => <tr key={row.id ?? "unassigned"}><th scope="row">{row.name}</th><td>{formatCents(row.recognizedCents)}</td></tr>)}</tbody></table></div> : <div className="reports-empty"><strong>Sem custos reconhecidos por etapa</strong><p>Itens sem reconhecimento não entram neste recorte.</p></div>}
      </section>

      <section aria-labelledby="report-environments-title" className="reports-panel">
        <div className="reports-section-heading"><div><span className="reports-eyebrow">Custo reconhecido da construção</span><h2 id="report-environments-title">Gastos por ambiente</h2><p>Classificação atual do item. Custos sem vínculo aparecem como “Sem ambiente”.</p></div></div>
        {costDimensions.environments.length ? <div className="reports-table-wrap"><table className="reports-table"><thead><tr><th>Ambiente</th><th>Custo reconhecido</th></tr></thead><tbody>{costDimensions.environments.map((row) => <tr key={row.id ?? "unassigned"}><th scope="row">{row.name}</th><td>{formatCents(row.recognizedCents)}</td></tr>)}</tbody></table></div> : <div className="reports-empty"><strong>Sem custos reconhecidos por ambiente</strong><p>Itens sem reconhecimento não entram neste recorte.</p></div>}
      </section>

      <section aria-labelledby="report-payables-title" className="reports-panel">
        <div className="reports-section-heading"><div><span className="reports-eyebrow">{payables.count} parcelas no recorte · saldo {formatCents(payables.openCents)}</span><h2 id="report-payables-title">Contas a pagar</h2><p>Pagamentos e créditos liquidados reduzem o saldo; não aumentam o custo reconhecido.</p></div></div>
        {payables.rows.length ? <div className="reports-table-wrap"><table className="reports-table reports-payables-table"><thead><tr><th>Vencimento</th><th>Status</th><th>Fornecedor ou profissional</th><th>Descrição</th><th>Valor original</th><th>Ajustes</th><th>Liquidado</th><th>Saldo</th></tr></thead><tbody>{payables.rows.map((row) => <tr key={row.installmentId}>
          <td>{formatCivilDate(row.dueOn)}</td><td>{row.status === "overdue" ? "Vencida" : row.status === "paid" ? "Paga" : "Em aberto"}</td>
          <td>{row.counterparty}</td><td>{row.description}</td><td>{formatCents(row.originalCents)}</td><td>{formatCents(row.adjustedCents)}</td><td>{formatCents(row.settledCents)}</td><td>{formatCents(row.remainingCents)}</td>
        </tr>)}</tbody></table></div> : <div className="reports-empty"><strong>Sem contas a pagar neste recorte</strong><p>A janela de datas considera o vencimento da parcela.</p></div>}
        {payables.truncated && <p className="reports-limit" role="status">Exibindo as primeiras 5.000 parcelas. Totais incluem todas as parcelas; use filtros para reduzir o recorte.</p>}
      </section>

      <CounterpartyTable title="Resumo de fornecedores" data={suppliers} />
      <CounterpartyTable title="Resumo de profissionais" data={professionals} showSpecialty />

      <section aria-labelledby="report-events-title" className="reports-panel">
        <div className="reports-section-heading"><div><span className="reports-eyebrow">Livro financeiro · {events.length}{report.eventsTruncated ? "+" : ""} eventos</span><h2 id="report-events-title">Eventos filtrados</h2><p>A prévia lista até 100 eventos; downloads incluem até 5.000 e sinalizam se houver mais.</p></div></div>
        <form className="reports-filters" method="get">
          <label><span>De · data do lançamento</span><input className="ui-input" defaultValue={filters.from} name="from" type="date" /></label>
          <label><span>Até · data do lançamento</span><input className="ui-input" defaultValue={filters.to} name="to" type="date" /></label>
          <label><span>Fornecedor ou profissional</span><select className="ui-input" defaultValue={filters.counterpartyId ?? ""} name="counterpartyId"><option value="">Todos</option>{(counterparties.data ?? []).map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
          <label><span>Categoria</span><select className="ui-input" defaultValue={filters.categoryId ?? ""} name="categoryId"><option value="">Todas</option>{(categories.data ?? []).map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
          <label><span>Etapa</span><select className="ui-input" defaultValue={filters.stageId ?? ""} name="stageId"><option value="">Todas</option>{(stages.data ?? []).map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
          <label><span>Ambiente</span><select className="ui-input" defaultValue={filters.environmentId ?? ""} name="environmentId"><option value="">Todos</option>{(environments.data ?? []).map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
          <button className="ui-button ui-button-secondary" type="submit">Aplicar filtros</button>
          <Link className="ui-button ui-button-secondary" href={"/obras/" + work.id + "/relatorios"}>Limpar filtros</Link>
        </form>
        {previewEvents.length ? <div className="reports-table-wrap"><table className="reports-table"><thead><tr><th>Data</th><th>Evento</th><th>Descrição</th><th>Fornecedor ou profissional</th><th>Compromisso</th><th>Custo</th><th>Pago</th><th>Caixa</th></tr></thead><tbody>{previewEvents.map((event) => <tr key={event.eventId}>
          <td>{formatCivilDate(event.occurredOn)}</td><td>{eventLabels[event.type]}</td><td>{event.description}</td><td>{event.counterparty ?? "—"}</td>
          <td>{formatCents(event.commitmentCents)}</td><td>{formatCents(event.recognizedCents)}</td><td>{formatCents(event.paidCents)}</td><td>{formatCents(event.cashCents)}</td>
        </tr>)}</tbody></table></div> : <div className="reports-empty"><strong>Nenhum evento neste filtro</strong><p>Amplie o período ou remova dimensões para consultar outros lançamentos.</p></div>}
      </section>
    </div>
  );
}
