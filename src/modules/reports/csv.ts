import { rowsToCsv } from "../exports/format";
import { formatCents } from "../dashboard/format";
import { getReportMetrics, reportCostDomainLabels, reportCostDomains } from "./metrics";
import { REPORT_EVENT_LIMIT } from "./pagination";
import { getReportDimensionFilterNotice } from "./types";
import type { ReportDocument } from "./types";

const columns = [
  "secao", "item", "referencia", "valor_texto", "valor_centavos", "orcamento_inicial_centavos",
  "orcamento_vigente_centavos", "custo_reconhecido_centavos", "compromisso_aberto_centavos", "compromisso_centavos",
  "pago_centavos", "caixa_centavos", "saldo_centavos", "ajustes_centavos", "original_centavos",
  "liquidado_centavos", "status", "data", "contraparte", "descricao", "tipo", "especialidade",
] as const;

const centColumns = new Set<string>([
  "valor_centavos", "orcamento_inicial_centavos", "orcamento_vigente_centavos", "custo_reconhecido_centavos",
  "compromisso_aberto_centavos", "compromisso_centavos", "pago_centavos", "caixa_centavos", "saldo_centavos", "ajustes_centavos",
  "original_centavos", "liquidado_centavos",
]);

/** One rectangular UTF-8 CSV with the same report sections and filtered events as PDF/XLSX. */
export function createCsvReport(report: ReportDocument): string {
  const dimensionFilterNotice = getReportDimensionFilterNotice(report);
  const rows: Record<string, unknown>[] = [
    { secao: "relatorio", item: "obra_nome", valor_texto: report.work.name },
    { secao: "relatorio", item: "obra_id", referencia: report.work.id },
    { secao: "relatorio", item: "gerado_em", referencia: report.generatedAt },
    { secao: "relatorio", item: "versao_template", referencia: report.templateVersion },
    { secao: "relatorio", item: "indicadores_ate", referencia: report.summary.asOf },
    { secao: "relatorio", item: "filtro_de", referencia: report.filters.from ?? "" },
    { secao: "relatorio", item: "filtro_ate", referencia: report.filters.to ?? "" },
    { secao: "relatorio", item: "filtro_contraparte", referencia: report.filters.counterpartyId ?? "" },
    { secao: "relatorio", item: "filtro_categoria", referencia: report.filters.categoryId ?? "" },
    { secao: "relatorio", item: "filtro_etapa", referencia: report.filters.stageId ?? "" },
    { secao: "relatorio", item: "filtro_ambiente", referencia: report.filters.environmentId ?? "" },
    ...(dimensionFilterNotice ? [{ secao: "relatorio", item: "aviso_filtros_dimensionais", valor_texto: dimensionFilterNotice }] : []),
    { secao: "relatorio", item: "contas_vencimento_de", referencia: report.filters.from ?? "" },
    { secao: "relatorio", item: "contas_vencimento_ate", referencia: report.filters.to ?? "" },
    { secao: "relatorio", item: "eventos_truncados", referencia: report.eventsTruncated ? "sim" : "não" },
    { secao: "relatorio", item: "limite_eventos", referencia: String(REPORT_EVENT_LIMIT) },
    { secao: "relatorio", item: "parcelas_truncadas", referencia: report.payables.truncated ? "sim" : "não" },
    { secao: "relatorio", item: "limite_parcelas", referencia: "5000" },
  ];
  for (const metric of getReportMetrics(report.summary)) {
    rows.push({ secao: "indicador", item: metric.label, valor_texto: metric.cents === null ? metric.unavailable ?? "Indisponível" : formatCents(metric.cents), valor_centavos: metric.cents ?? "" });
  }
  for (const domain of reportCostDomains) {
    rows.push({
      secao: "finalidade", item: reportCostDomainLabels[domain],
      orcamento_inicial_centavos: report.summary.budgetInitial?.[domain] ?? "",
      orcamento_vigente_centavos: report.summary.budgetCurrent?.[domain] ?? "",
      custo_reconhecido_centavos: report.summary.recognized[domain],
      compromisso_aberto_centavos: report.summary.commitmentOpen[domain],
      valor_texto: `Custo reconhecido ${formatCents(report.summary.recognized[domain])}; compromisso aberto ${formatCents(report.summary.commitmentOpen[domain])}`,
    });
  }
  for (const month of report.summary.monthly) rows.push({ secao: "mensal", item: month.month, custo_reconhecido_centavos: month.recognizedCents, pago_centavos: month.paidCents });
  for (const category of report.summary.categories) rows.push({ secao: "categoria", item: category.name, referencia: category.id, custo_reconhecido_centavos: category.recognizedCents });
  for (const stage of report.costDimensions.stages) rows.push({ secao: "etapa", item: stage.name, referencia: stage.id ?? "", custo_reconhecido_centavos: stage.recognizedCents });
  for (const environment of report.costDimensions.environments) rows.push({ secao: "ambiente", item: environment.name, referencia: environment.id ?? "", custo_reconhecido_centavos: environment.recognizedCents });
  rows.push({ secao: "contas_a_pagar", item: "total_de_parcelas", referencia: String(report.payables.count), saldo_centavos: report.payables.openCents, valor_texto: formatCents(report.payables.openCents) });
  rows.push({ secao: "contas_a_pagar", item: "saldo_liquido", saldo_centavos: report.payables.remainingCents, valor_texto: formatCents(report.payables.remainingCents) });
  for (const payable of report.payables.rows) rows.push({
    secao: "conta_a_pagar", item: payable.description, referencia: payable.installmentId, data: payable.dueOn,
    contraparte: payable.counterparty, status: payable.status, original_centavos: payable.originalCents,
    ajustes_centavos: payable.adjustedCents, liquidado_centavos: payable.settledCents,
    saldo_centavos: payable.remainingCents, valor_texto: formatCents(payable.remainingCents),
  });
  for (const [section, group] of [["fornecedor", report.suppliers], ["profissional", report.professionals]] as const) {
    rows.push({ secao: section, item: "total_de_contrapartes", referencia: String(group.count),
      custo_reconhecido_centavos: group.recognizedCents, compromisso_aberto_centavos: group.commitmentCents,
      saldo_centavos: group.payableCents, pago_centavos: group.paidCents, caixa_centavos: group.cashCents,
      valor_texto: `Custo ${formatCents(group.recognizedCents)}; compromisso ${formatCents(group.commitmentCents)}; pago ${formatCents(group.paidCents)}; caixa ${formatCents(group.cashCents)}` });
    for (const party of group.rows) rows.push({
      secao: section, item: party.name, referencia: party.counterpartyId, especialidade: party.specialty ?? "",
      custo_reconhecido_centavos: party.recognizedCents, compromisso_aberto_centavos: party.commitmentCents,
      saldo_centavos: party.payableCents, pago_centavos: party.paidCents, caixa_centavos: party.cashCents,
      valor_texto: `Custo ${formatCents(party.recognizedCents)}; compromisso ${formatCents(party.commitmentCents)}; a pagar ${formatCents(party.payableCents)}; pago ${formatCents(party.paidCents)}; caixa ${formatCents(party.cashCents)}`,
    });
  }
  for (const event of report.events) {
    rows.push({
      secao: "evento", item: event.occurredOn, referencia: event.eventId, data: event.occurredOn,
      tipo: event.type, descricao: event.description, contraparte: event.counterparty ?? "",
      compromisso_centavos: event.commitmentCents, custo_reconhecido_centavos: event.recognizedCents,
      pago_centavos: event.paidCents, caixa_centavos: event.cashCents,
    });
  }
  return rowsToCsv(columns, rows, centColumns);
}
