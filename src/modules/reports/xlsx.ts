import "server-only";
import ExcelJS from "exceljs";
import { neutralizeFormula, type Report } from "./build-report";

const CURRENCY = '"R$" #,##0.00';
const HEADER_FILL: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE8EEF5" } };

const reais = (cents: number) => cents / 100;
const toDate = (iso: string) => new Date(`${iso}T00:00:00Z`);

function styleHeader(row: ExcelJS.Row) {
  row.font = { bold: true };
  row.eachCell((cell) => { cell.fill = HEADER_FILL; });
}

export async function buildWorkbook(report: Report): Promise<Uint8Array> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Construlink";

  const sheet = workbook.addWorksheet("Despesas", { views: [{ state: "frozen", ySplit: 1 }] });
  sheet.columns = [
    { header: "Data", key: "date", width: 12, style: { numFmt: "dd/mm/yyyy" } },
    { header: "Descrição", key: "description", width: 38 },
    { header: "Categoria", key: "category", width: 22 },
    { header: "Fornecedor", key: "counterparty", width: 26 },
    { header: "Valor", key: "amount", width: 16, style: { numFmt: CURRENCY } },
    { header: "Situação", key: "status", width: 12 },
    { header: "Vencimento", key: "dueOn", width: 13, style: { numFmt: "dd/mm/yyyy" } },
  ];
  styleHeader(sheet.getRow(1));
  for (const e of report.expenses) {
    sheet.addRow({
      date: toDate(e.date),
      description: neutralizeFormula(e.description),
      category: neutralizeFormula(e.category),
      counterparty: neutralizeFormula(e.counterparty),
      amount: reais(e.amountCents),
      status: e.status,
      dueOn: e.dueOn ? toDate(e.dueOn) : null,
    });
  }
  sheet.addRow({ description: "Total", amount: reais(report.totals.spentCents) }).font = { bold: true };
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: 7 } };

  const summary = workbook.addWorksheet("Resumo", { views: [{ state: "frozen", ySplit: 1 }] });
  summary.columns = [
    { header: "Categoria", key: "name", width: 26 },
    { header: "Previsto", key: "planned", width: 16, style: { numFmt: CURRENCY } },
    { header: "Gasto", key: "spent", width: 16, style: { numFmt: CURRENCY } },
    { header: "Pago", key: "paid", width: 16, style: { numFmt: CURRENCY } },
    { header: "A pagar", key: "pending", width: 16, style: { numFmt: CURRENCY } },
  ];
  styleHeader(summary.getRow(1));
  for (const c of report.categories) {
    summary.addRow({ name: neutralizeFormula(c.name), planned: reais(c.plannedCents), spent: reais(c.spentCents), paid: reais(c.paidCents), pending: reais(c.pendingCents) });
  }
  const t = report.totals;
  summary.addRow({ name: "Total", planned: reais(t.plannedCents), spent: reais(t.spentCents), paid: reais(t.paidCents), pending: reais(t.pendingCents) }).font = { bold: true };
  summary.addRow([]);
  summary.addRow([neutralizeFormula(`Obra: ${report.workName}`)]);
  summary.addRow([`Período: ${report.periodLabel}`]);
  for (const label of report.filterLabels) summary.addRow([neutralizeFormula(label)]);

  return new Uint8Array(await workbook.xlsx.writeBuffer());
}
