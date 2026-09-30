import { PassThrough } from "node:stream";
import { formatCents as formatScreenCents, formatCivilDate } from "../dashboard/format";
import { getReportMetrics, reportCostDomainLabels, reportCostDomains } from "./metrics";
import { getReportDimensionFilterNotice } from "./types";
import type { ReportDocument } from "./types";

// The standard Helvetica font is WinAnsi-encoded and has no U+2212, so use an ASCII minus.
const formatCents = (cents: string) => formatScreenCents(cents).replace("−", "-");

const eventLabels: Record<ReportDocument["events"][number]["type"], string> = {
  record_expense: "Despesa", confirm_commitment: "Compromisso", create_obligation: "Obrigação",
  recognize: "Recebimento", pay: "Pagamento", advance: "Adiantamento", apply_credit: "Crédito aplicado",
  adjust: "Ajuste", cancel: "Cancelamento", return: "Devolução", refund: "Reembolso", reverse: "Estorno",
  transfer: "Transferência", fund: "Aporte", draw_loan: "Liberação de financiamento", repay_loan: "Amortização",
};

function ensureSpace(doc: PDFKit.PDFDocument, height: number) {
  if (doc.y + height > doc.page.height - doc.page.margins.bottom) doc.addPage();
}

export async function createPdfReport(report: ReportDocument): Promise<Uint8Array> {
  const { default: PDFDocument } = await import("pdfkit");
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 44, compress: true, info: { Title: `Relatório financeiro · ${report.work.name}`, Author: "Construlink" } });
    const output = new PassThrough();
    const chunks: Buffer[] = [];
    output.on("data", (chunk: Buffer) => chunks.push(chunk));
    output.on("error", reject);
    output.on("end", () => resolve(new Uint8Array(Buffer.concat(chunks))));
    doc.on("error", reject);
    doc.pipe(output);

    doc.font("Helvetica-Bold").fontSize(18).fillColor("#172c29").text("Relatório financeiro da obra");
    doc.moveDown(0.35).font("Helvetica").fontSize(10).fillColor("#455451");
    doc.text(`Obra: ${report.work.name}`);
    doc.text(`Gerado em: ${new Date(report.generatedAt).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}`);
    doc.text(`Eventos: ${report.filters.from ? formatCivilDate(report.filters.from) : "todo o período"} até ${report.filters.to ? formatCivilDate(report.filters.to) : "hoje"}`);
    doc.text(`Contas a pagar por vencimento: ${report.filters.from ? formatCivilDate(report.filters.from) : "todo o período"} até ${report.filters.to ? formatCivilDate(report.filters.to) : "hoje"}`);
    doc.text(`Versão do relatório: ${report.templateVersion}`);
    doc.text("Indicadores financeiros até: " + formatCivilDate(report.summary.asOf));
    const dimensionFilterNotice = getReportDimensionFilterNotice(report);
    if (dimensionFilterNotice) {
      doc.moveDown(0.4).font("Helvetica-Bold").fontSize(8).fillColor("#80560b").text(dimensionFilterNotice);
    }
    doc.moveDown(1).font("Helvetica-Bold").fontSize(13).fillColor("#172c29").text("Indicadores financeiros");
    doc.moveDown(0.3).font("Helvetica").fontSize(9).fillColor("#182320");
    for (const metric of getReportMetrics(report.summary)) {
      ensureSpace(doc, 18);
      doc.text(metric.label, { continued: true, width: 350 });
      doc.text(metric.cents === null ? metric.unavailable ?? "Indisponível" : formatCents(metric.cents), { align: "right" });
    }
    doc.moveDown(0.3).fontSize(8).fillColor("#596663").text("Financiamento liberado é fonte de recursos. Não reduz custo da construção; principal devido permanece separado.");
    doc.moveDown(0.9).font("Helvetica-Bold").fontSize(13).fillColor("#172c29").text("Investimento por finalidade");
    doc.moveDown(0.3).font("Helvetica").fontSize(8.5).fillColor("#182320");
    for (const domain of reportCostDomains) {
      const initial = report.summary.budgetInitial?.[domain] ?? null;
      const current = report.summary.budgetCurrent?.[domain] ?? null;
      const row = reportCostDomainLabels[domain] + " · inicial " + (initial === null ? "não definido" : formatCents(initial))
        + " · vigente " + (current === null ? "não definido" : formatCents(current))
        + " · reconhecido " + formatCents(report.summary.recognized[domain])
        + " · compromisso " + formatCents(report.summary.commitmentOpen[domain]);
      ensureSpace(doc, doc.heightOfString(row, { width: doc.page.width - doc.page.margins.left - doc.page.margins.right }) + 4);
      doc.text(row);
    }
    if (report.summary.monthly.length) {
      doc.moveDown(1).font("Helvetica-Bold").fontSize(13).fillColor("#172c29").text("Despesas por mês · últimos 12 meses");
      doc.moveDown(0.3).font("Helvetica").fontSize(8.5).fillColor("#182320");
      for (const row of report.summary.monthly) {
        ensureSpace(doc, 16);
        doc.text(row.month + " · custo " + formatCents(row.recognizedCents) + " · pago " + formatCents(row.paidCents));
      }
    }
    if (report.summary.categories.length) {
      doc.moveDown(0.8).font("Helvetica-Bold").fontSize(13).fillColor("#172c29").text("Até 10 maiores categorias");
      doc.moveDown(0.3).font("Helvetica").fontSize(8.5).fillColor("#182320");
      for (const row of report.summary.categories) {
        ensureSpace(doc, 16);
        doc.text(row.name + " · " + formatCents(row.recognizedCents));
      }
    }
    for (const [title, rows] of [
      ["Gastos por etapa · classificação atual", report.costDimensions.stages],
      ["Gastos por ambiente · classificação atual", report.costDimensions.environments],
    ] as const) {
      doc.moveDown(0.8).font("Helvetica-Bold").fontSize(13).fillColor("#172c29").text(title);
      doc.moveDown(0.3).font("Helvetica").fontSize(8.5).fillColor("#182320");
      if (!rows.length) {
        ensureSpace(doc, 16);
        doc.text("Sem custos reconhecidos neste recorte.");
      }
      for (const row of rows) {
        ensureSpace(doc, 16);
        doc.text(row.name + " · " + formatCents(row.recognizedCents));
      }
    }
    doc.moveDown(0.8).font("Helvetica-Bold").fontSize(13).fillColor("#172c29").text("Contas a pagar");
    doc.moveDown(0.3).font("Helvetica").fontSize(8.5).fillColor("#182320");
    doc.text(`${report.payables.count} parcelas · saldo em aberto ${formatCents(report.payables.openCents)} · saldo líquido ${formatCents(report.payables.remainingCents)}`);
    for (const row of report.payables.rows) {
      const line = `${formatCivilDate(row.dueOn)} · ${row.status} · ${row.counterparty} · ${row.description}\nOriginal ${formatCents(row.originalCents)} · ajustes ${formatCents(row.adjustedCents)} · liquidado ${formatCents(row.settledCents)} · saldo ${formatCents(row.remainingCents)}`;
      ensureSpace(doc, doc.heightOfString(line, { width: doc.page.width - doc.page.margins.left - doc.page.margins.right }) + 5);
      doc.text(line);
    }
    if (report.payables.truncated) {
      ensureSpace(doc, 20);
      doc.font("Helvetica-Bold").text("Exibindo as primeiras 5.000 parcelas. Os totais incluem todas as parcelas.");
      doc.font("Helvetica");
    }
    for (const [title, group] of [["Fornecedores", report.suppliers], ["Profissionais", report.professionals]] as const) {
      doc.moveDown(0.8).font("Helvetica-Bold").fontSize(13).fillColor("#172c29").text(title);
      doc.moveDown(0.3).font("Helvetica").fontSize(8.5).fillColor("#182320");
      doc.text(`${group.count} registros · reconhecido ${formatCents(group.recognizedCents)} · compromisso ${formatCents(group.commitmentCents)} · a pagar ${formatCents(group.payableCents)} · pago ${formatCents(group.paidCents)} · caixa ${formatCents(group.cashCents)}`);
      for (const row of group.rows) {
        const line = `${row.name}${row.specialty ? ` · ${row.specialty}` : ""}\nReconhecido ${formatCents(row.recognizedCents)} · compromisso ${formatCents(row.commitmentCents)} · a pagar ${formatCents(row.payableCents)} · pago ${formatCents(row.paidCents)} · caixa ${formatCents(row.cashCents)}`;
        ensureSpace(doc, doc.heightOfString(line, { width: doc.page.width - doc.page.margins.left - doc.page.margins.right }) + 5);
        doc.text(line);
      }
      if (group.truncated) {
        ensureSpace(doc, 20);
        doc.font("Helvetica-Bold").text("Exibindo as primeiras 1.000 contrapartes. Os totais incluem todas.");
        doc.font("Helvetica");
      }
    }
    doc.moveDown(1).font("Helvetica-Bold").fontSize(13).fillColor("#172c29").text("Eventos financeiros filtrados");
    doc.moveDown(0.35);

    if (!report.events.length) {
      doc.font("Helvetica").fontSize(9).fillColor("#455451").text("Nenhum evento financeiro corresponde a estes filtros.");
    }
    for (const event of report.events) {
      const description = `${formatCivilDate(event.occurredOn)} · ${eventLabels[event.type]}${event.counterparty ? ` · ${event.counterparty}` : ""}\n${event.description}\nCompromisso ${formatCents(event.commitmentCents)} · Custo ${formatCents(event.recognizedCents)} · Pago ${formatCents(event.paidCents)} · Caixa ${formatCents(event.cashCents)}`;
      const height = doc.heightOfString(description, { width: doc.page.width - doc.page.margins.left - doc.page.margins.right }) + 12;
      ensureSpace(doc, height);
      doc.font("Helvetica").fontSize(8.5).fillColor("#182320").text(description, { paragraphGap: 3 });
      doc.moveDown(0.5);
    }
    if (report.eventsTruncated) {
      ensureSpace(doc, 24);
      doc.font("Helvetica-Bold").fontSize(8).fillColor("#80560b").text("Relatório limitado aos primeiros 5.000 eventos. Aplique filtros de data para reduzir o período.");
    }

    doc.end();
  });
}
