import type ExcelJS from "exceljs";
import { formatCents } from "../dashboard/format";
import { getReportMetrics, reportCostDomainLabels, reportCostDomains } from "./metrics";
import { getReportDimensionFilterNotice } from "./types";
import type { ReportDocument } from "./types";

const eventLabels: Record<ReportDocument["events"][number]["type"], string> = {
  record_expense: "Despesa", confirm_commitment: "Compromisso", create_obligation: "Obrigação",
  recognize: "Recebimento", pay: "Pagamento", advance: "Adiantamento", apply_credit: "Crédito aplicado",
  adjust: "Ajuste", cancel: "Cancelamento", return: "Devolução", refund: "Reembolso", reverse: "Estorno",
  transfer: "Transferência", fund: "Aporte", draw_loan: "Liberação de financiamento", repay_loan: "Amortização",
};

function setTextColumns(worksheet: ExcelJS.Worksheet, columns: number[]) {
  for (const column of columns) worksheet.getColumn(column).numFmt = "@";
}

export async function createXlsxReport(report: ReportDocument): Promise<Uint8Array> {
  const { default: ExcelJS } = await import("exceljs");
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Construlink";
  workbook.created = new Date(report.generatedAt);
  workbook.subject = "Relatório financeiro da obra";

  const summary = workbook.addWorksheet("Resumo financeiro");
  summary.addRow(["Relatório financeiro da obra"]);
  summary.addRow(["Obra", report.work.name]);
  summary.addRow(["Gerado em", report.generatedAt]);
  summary.addRow(["Versão do relatório", report.templateVersion]);
  summary.addRow(["Período dos eventos", report.filters.from ?? "Todo o período", report.filters.to ?? "Até hoje"]);
  summary.addRow(["Contas a pagar por vencimento", report.filters.from ?? "Todo o período", report.filters.to ?? "Até hoje"]);
  summary.addRow(["Indicadores financeiros até", report.summary.asOf]);
  summary.addRow(["Indicador", "Valor exato em centavos", "Valor exibido"]);
  for (const metric of getReportMetrics(report.summary)) {
    summary.addRow([metric.label, metric.cents ?? metric.unavailable ?? "Indisponível", metric.cents === null ? metric.unavailable ?? "Indisponível" : formatCents(metric.cents)]);
  }
  const metricEndRow = summary.rowCount;
  summary.addRow(["Financiamento liberado não reduz custo da construção; principal devido aparece separado."]);
  const dimensionFilterNotice = getReportDimensionFilterNotice(report);
  if (dimensionFilterNotice) summary.addRow([dimensionFilterNotice]);
  summary.getRow(1).font = { bold: true, size: 16 };
  summary.getRow(8).font = { bold: true };
  summary.columns = [{ width: 48 }, { width: 28 }, { width: 26 }];
  setTextColumns(summary, [2, 3]);
  summary.views = [{ state: "frozen", ySplit: 8 }];
  summary.autoFilter = "A8:C" + metricEndRow;

  const domains = workbook.addWorksheet("Investimento por finalidade");
  domains.addRow(["Finalidade", "Orçamento inicial (centavos)", "Orçamento vigente (centavos)", "Custo reconhecido (centavos)", "Compromisso aberto (centavos)"]);
  for (const domain of reportCostDomains) {
    domains.addRow([
      reportCostDomainLabels[domain],
      report.summary.budgetInitial?.[domain] ?? "—",
      report.summary.budgetCurrent?.[domain] ?? "—",
      report.summary.recognized[domain],
      report.summary.commitmentOpen[domain],
    ]);
  }
  domains.getRow(1).font = { bold: true };
  domains.getRow(1).alignment = { wrapText: true, vertical: "middle" };
  domains.getRow(1).height = 34;
  domains.columns = [{ width: 24 }, { width: 32 }, { width: 34 }, { width: 30 }, { width: 32 }];
  setTextColumns(domains, [2, 3, 4, 5]);
  domains.views = [{ state: "frozen", ySplit: 1 }];
  domains.autoFilter = "A1:E" + domains.rowCount;

  const monthly = workbook.addWorksheet("Despesas mensais - 12 meses");
  monthly.addRow(["Mês", "Custo reconhecido (centavos)", "Valor pago (centavos)", "Custo reconhecido", "Valor pago"]);
  for (const row of report.summary.monthly) {
    monthly.addRow([row.month, row.recognizedCents, row.paidCents, formatCents(row.recognizedCents), formatCents(row.paidCents)]);
  }
  monthly.getRow(1).font = { bold: true };
  monthly.columns = [{ width: 18 }, { width: 30 }, { width: 25 }, { width: 24 }, { width: 20 }];
  setTextColumns(monthly, [2, 3, 4, 5]);
  monthly.views = [{ state: "frozen", ySplit: 1 }];
  monthly.autoFilter = "A1:E" + monthly.rowCount;

  const categories = workbook.addWorksheet("10 maiores categorias");
  categories.addRow(["ID da categoria", "Categoria", "Custo reconhecido (centavos)", "Custo reconhecido"]);
  for (const row of report.summary.categories) {
    categories.addRow([row.id, row.name, row.recognizedCents, formatCents(row.recognizedCents)]);
  }
  categories.getRow(1).font = { bold: true };
  categories.columns = [{ width: 40 }, { width: 28 }, { width: 32 }, { width: 24 }];
  setTextColumns(categories, [1, 3, 4]);
  categories.views = [{ state: "frozen", ySplit: 1 }];
  categories.autoFilter = "A1:D" + categories.rowCount;

  const stages = workbook.addWorksheet("Gastos por etapa");
  stages.addRow(["Etapa atual", "Custo reconhecido da construção (centavos)", "Custo reconhecido"]);
  for (const row of report.costDimensions.stages) {
    stages.addRow([row.name, row.recognizedCents, formatCents(row.recognizedCents)]);
  }
  stages.getRow(1).font = { bold: true };
  stages.columns = [{ width: 30 }, { width: 42 }, { width: 26 }];
  setTextColumns(stages, [2, 3]);
  stages.views = [{ state: "frozen", ySplit: 1 }];
  stages.autoFilter = "A1:C" + stages.rowCount;

  const environments = workbook.addWorksheet("Gastos por ambiente");
  environments.addRow(["Ambiente atual", "Custo reconhecido da construção (centavos)", "Custo reconhecido"]);
  for (const row of report.costDimensions.environments) {
    environments.addRow([row.name, row.recognizedCents, formatCents(row.recognizedCents)]);
  }
  environments.getRow(1).font = { bold: true };
  environments.columns = [{ width: 30 }, { width: 42 }, { width: 26 }];
  setTextColumns(environments, [2, 3]);
  environments.views = [{ state: "frozen", ySplit: 1 }];
  environments.autoFilter = "A1:C" + environments.rowCount;

  const events = workbook.addWorksheet("Eventos financeiros");
  events.addRow(["Data", "Evento", "Descrição", "Fornecedor ou profissional", "Compromisso (centavos)", "Custo reconhecido (centavos)", "Pagamento (centavos)", "Caixa (centavos)"]);
  for (const event of report.events) {
    events.addRow([
      event.occurredOn,
      eventLabels[event.type],
      event.description,
      event.counterparty ?? "",
      event.commitmentCents,
      event.recognizedCents,
      event.paidCents,
      event.cashCents,
    ]);
  }
  if (report.eventsTruncated) events.addRow(["Relatório limitado aos primeiros 5.000 eventos. Aplique filtros de data para reduzir o período."]);
  events.getRow(1).font = { bold: true };
  events.getRow(1).alignment = { wrapText: true, vertical: "middle" };
  events.getRow(1).height = 40;
  events.columns = [{ width: 14 }, { width: 22 }, { width: 44 }, { width: 30 }, { width: 24 }, { width: 29 }, { width: 22 }, { width: 19 }];
  setTextColumns(events, [5, 6, 7, 8]);
  events.views = [{ state: "frozen", ySplit: 1 }];
  events.autoFilter = "A1:H" + events.rowCount;

  const payables = workbook.addWorksheet("Contas a pagar");
  payables.addRow(["Parcelas", String(report.payables.count), "Saldo em aberto (centavos)", report.payables.openCents,
    "Saldo em aberto (BRL)", formatCents(report.payables.openCents)]);
  payables.addRow(["Data financeira de referência", report.summary.asOf, "Linhas exibidas", String(report.payables.rows.length),
    "Limitado", report.payables.truncated ? "sim" : "não"]);
  payables.addRow(["Vencimento", "Status", "Fornecedor ou profissional", "Descrição", "Parcela (centavos)",
    "Ajustes (centavos)", "Liquidado (centavos)", "Saldo (centavos)"]);
  for (const row of report.payables.rows) {
    payables.addRow([row.dueOn, row.status, row.counterparty, row.description, row.originalCents,
      row.adjustedCents, row.settledCents, row.remainingCents]);
  }
  payables.getRow(3).font = { bold: true };
  payables.columns = [{ width: 16 }, { width: 14 }, { width: 30 }, { width: 42 }, { width: 24 }, { width: 22 }, { width: 20 }, { width: 20 }];
  setTextColumns(payables, [1, 2, 5, 6, 7, 8]);
  payables.views = [{ state: "frozen", ySplit: 3 }];
  payables.autoFilter = "A3:H" + payables.rowCount;

  const suppliers = workbook.addWorksheet("Fornecedores");
  suppliers.addRow(["Fornecedores", String(report.suppliers.count), "Custo reconhecido (centavos)", report.suppliers.recognizedCents,
    "Compromisso (centavos)", report.suppliers.commitmentCents, "A pagar (centavos)", report.suppliers.payableCents,
    "Pago (centavos)", report.suppliers.paidCents, "Caixa (centavos)", report.suppliers.cashCents,
    "Limitado", report.suppliers.truncated ? "sim" : "não"]);
  suppliers.addRow(["Fornecedor", "Custo reconhecido (centavos)", "Compromisso (centavos)", "A pagar (centavos)", "Pago (centavos)", "Caixa (centavos)"]);
  for (const row of report.suppliers.rows) suppliers.addRow([
    row.name, row.recognizedCents, row.commitmentCents, row.payableCents, row.paidCents, row.cashCents,
  ]);
  suppliers.getRow(2).font = { bold: true };
  suppliers.columns = [{ width: 36 }, { width: 30 }, { width: 27 }, { width: 24 }, { width: 22 }, { width: 22 }];
  setTextColumns(suppliers, [2, 3, 4, 5, 6]);
  suppliers.views = [{ state: "frozen", ySplit: 2 }];
  suppliers.autoFilter = "A2:F" + suppliers.rowCount;

  const professionals = workbook.addWorksheet("Profissionais");
  professionals.addRow(["Profissionais", String(report.professionals.count), "Custo reconhecido (centavos)", report.professionals.recognizedCents,
    "Compromisso (centavos)", report.professionals.commitmentCents, "A pagar (centavos)", report.professionals.payableCents,
    "Pago (centavos)", report.professionals.paidCents, "Caixa (centavos)", report.professionals.cashCents,
    "Limitado", report.professionals.truncated ? "sim" : "não"]);
  professionals.addRow(["Profissional", "Especialidade", "Custo reconhecido (centavos)", "Compromisso (centavos)", "A pagar (centavos)", "Pago (centavos)", "Caixa (centavos)"]);
  for (const row of report.professionals.rows) professionals.addRow([
    row.name, row.specialty ?? "", row.recognizedCents, row.commitmentCents, row.payableCents, row.paidCents, row.cashCents,
  ]);
  professionals.getRow(2).font = { bold: true };
  professionals.columns = [{ width: 34 }, { width: 28 }, { width: 30 }, { width: 27 }, { width: 24 }, { width: 22 }, { width: 22 }];
  setTextColumns(professionals, [3, 4, 5, 6, 7]);
  professionals.views = [{ state: "frozen", ySplit: 2 }];
  professionals.autoFilter = "A2:G" + professionals.rowCount;

  const bytes = await workbook.xlsx.writeBuffer();
  return new Uint8Array(bytes);
}
