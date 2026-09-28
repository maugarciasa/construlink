import { rowsToCsv } from "../exports/format";
import { getReportMetrics, reportCostDomainLabels, reportCostDomains } from "./metrics";
import { REPORT_EVENT_LIMIT } from "./pagination";
import type { ReportDocument } from "./types";

const columns = [
  "secao", "item", "referencia", "valor_texto", "valor_centavos", "orcamento_inicial_centavos",
  "orcamento_vigente_centavos", "custo_reconhecido_centavos", "compromisso_aberto_centavos",
  "pago_centavos", "caixa_centavos", "data", "contraparte", "descricao", "tipo",
] as const;

const centColumns = new Set<string>(columns.slice(4, 11));

/** One rectangular UTF-8 CSV with the same report sections and filtered events as PDF/XLSX. */
export function createCsvReport(report: ReportDocument): string {
  const rows: Record<string, unknown>[] = [
    { secao: "relatorio", item: "obra_nome", valor_texto: report.work.name },
    { secao: "relatorio", item: "obra_id", referencia: report.work.id },
    { secao: "relatorio", item: "gerado_em", referencia: report.generatedAt },
    { secao: "relatorio", item: "indicadores_ate", referencia: report.summary.asOf },
    { secao: "relatorio", item: "filtro_de", referencia: report.filters.from ?? "" },
    { secao: "relatorio", item: "filtro_ate", referencia: report.filters.to ?? "" },
    { secao: "relatorio", item: "filtro_contraparte", referencia: report.filters.counterpartyId ?? "" },
    { secao: "relatorio", item: "filtro_categoria", referencia: report.filters.categoryId ?? "" },
    { secao: "relatorio", item: "filtro_etapa", referencia: report.filters.stageId ?? "" },
    { secao: "relatorio", item: "filtro_ambiente", referencia: report.filters.environmentId ?? "" },
    { secao: "relatorio", item: "eventos_truncados", referencia: report.eventsTruncated ? "sim" : "não" },
    { secao: "relatorio", item: "limite_eventos", referencia: String(REPORT_EVENT_LIMIT) },
  ];
  for (const metric of getReportMetrics(report.summary)) {
    rows.push({ secao: "indicador", item: metric.label, valor_centavos: metric.cents ?? "", descricao: metric.cents === null ? metric.unavailable ?? "Indisponível" : "" });
  }
  for (const domain of reportCostDomains) {
    rows.push({
      secao: "finalidade", item: reportCostDomainLabels[domain],
      orcamento_inicial_centavos: report.summary.budgetInitial?.[domain] ?? "",
      orcamento_vigente_centavos: report.summary.budgetCurrent?.[domain] ?? "",
      custo_reconhecido_centavos: report.summary.recognized[domain],
      compromisso_aberto_centavos: report.summary.commitmentOpen[domain],
    });
  }
  for (const month of report.summary.monthly) rows.push({ secao: "mensal", item: month.month, custo_reconhecido_centavos: month.recognizedCents, pago_centavos: month.paidCents });
  for (const category of report.summary.categories) rows.push({ secao: "categoria", item: category.name, referencia: category.id, custo_reconhecido_centavos: category.recognizedCents });
  for (const stage of report.costDimensions.stages) rows.push({ secao: "etapa", item: stage.name, referencia: stage.id ?? "", custo_reconhecido_centavos: stage.recognizedCents });
  for (const environment of report.costDimensions.environments) rows.push({ secao: "ambiente", item: environment.name, referencia: environment.id ?? "", custo_reconhecido_centavos: environment.recognizedCents });
  for (const event of report.events) {
    rows.push({
      secao: "evento", item: event.occurredOn, referencia: event.eventId, data: event.occurredOn,
      tipo: event.type, descricao: event.description, contraparte: event.counterparty ?? "",
      compromisso_aberto_centavos: event.commitmentCents, custo_reconhecido_centavos: event.recognizedCents,
      pago_centavos: event.paidCents, caixa_centavos: event.cashCents,
    });
  }
  return rowsToCsv(columns, rows, centColumns);
}
