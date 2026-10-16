import "server-only";
import { PDFDocument, StandardFonts, rgb, type PDFFont } from "pdf-lib";
import { formatBRL, formatDateBR } from "@/lib/format";
import type { Report } from "./build-report";

const PAGE: [number, number] = [842, 595]; // A4 paisagem
const MARGIN = 36;
const ROW = 17;
const SIZE = 9;
const INK = rgb(0.1, 0.1, 0.12);
const MUTED = rgb(0.4, 0.4, 0.45);
const HEADER_BG = rgb(0.91, 0.93, 0.96);

type Column = { title: string; width: number; right?: boolean };

/** Helvetica só desenha Latin-1: o resto (emoji, quebra de linha) vira espaço ou "?". */
function clean(text: string, font: PDFFont) {
  const supported = new Set(font.getCharacterSet());
  return Array.from(text.replace(/\s+/g, " "), (ch) => (supported.has(ch.codePointAt(0) as number) ? ch : "?")).join("");
}

function fit(text: string, font: PDFFont, size: number, width: number) {
  let out = clean(text, font);
  if (font.widthOfTextAtSize(out, size) <= width) return out;
  while (out.length > 1 && font.widthOfTextAtSize(`${out}...`, size) > width) out = out.slice(0, -1);
  return `${out}...`;
}

/** Larguras somam 706pt (a área útil da página). "Situação" cabe "Parcialmente paga (dd/mm)". */
export const EXPENSE_COLUMNS: Column[] = [
  { title: "Data", width: 58 },
  { title: "Descrição", width: 200 },
  { title: "Categoria", width: 112 },
  { title: "Fornecedor", width: 132 },
  { title: "Valor", width: 90, right: true },
  { title: "Situação", width: 114 },
];

export async function buildPdf(report: Report, generatedOn: string): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  doc.setTitle(clean(`Relatório de despesas - ${report.workName}`, font));
  doc.setCreator("Construlink");
  const innerWidth = PAGE[0] - MARGIN * 2;

  let page = doc.addPage(PAGE);
  let y = PAGE[1] - MARGIN;

  const newPage = () => {
    page = doc.addPage(PAGE);
    y = PAGE[1] - MARGIN;
  };

  const rowOf = (columns: Column[], cells: string[], opts: { bold?: boolean; background?: boolean } = {}) => {
    if (y - ROW < MARGIN + 14) newPage();
    if (opts.background) page.drawRectangle({ x: MARGIN, y: y - ROW + 4, width: innerWidth, height: ROW, color: HEADER_BG });
    const f = opts.bold ? bold : font;
    let x = MARGIN;
    columns.forEach((col, i) => {
      const text = fit(cells[i] ?? "", f, SIZE, col.width - 8);
      const tx = col.right ? x + col.width - 4 - f.widthOfTextAtSize(text, SIZE) : x + 4;
      page.drawText(text, { x: tx, y: y - 8, size: SIZE, font: f, color: INK });
      x += col.width;
    });
    y -= ROW;
  };

  const table = (columns: Column[], rows: string[][], footer?: string[]) => {
    const head = () => rowOf(columns, columns.map((c) => c.title), { bold: true, background: true });
    if (y - ROW * 3 < MARGIN + 14) newPage();
    head();
    for (const cells of rows) {
      if (y - ROW < MARGIN + 14) {
        newPage();
        head();
      }
      rowOf(columns, cells);
    }
    if (footer) rowOf(columns, footer, { bold: true });
  };

  page.drawText("Relatório de despesas", { x: MARGIN, y: y - 16, size: 16, font: bold, color: INK });
  y -= 24;
  page.drawText(fit(report.workName, bold, 12, innerWidth), { x: MARGIN, y: y - 12, size: 12, font: bold, color: INK });
  y -= 18;
  const meta = [`Período: ${report.periodLabel}`, ...report.filterLabels, `Gerado em ${formatDateBR(generatedOn)}`].join("  |  ");
  page.drawText(fit(meta, font, SIZE, innerWidth), { x: MARGIN, y: y - 10, size: SIZE, font, color: MUTED });
  y -= 24;

  if (report.expenses.length) {
    table(
      EXPENSE_COLUMNS,
      report.expenses.map((e) => [
        formatDateBR(e.date),
        e.description,
        e.category,
        e.counterparty,
        formatBRL(e.amountCents),
        e.dueOn ? `${e.status} (${formatDateBR(e.dueOn).slice(0, 5)})` : e.status,
      ]),
      ["", `Total (${report.expenses.length})`, "", "", formatBRL(report.totals.spentCents), ""],
    );
  } else {
    page.drawText("Nenhuma despesa neste filtro.", { x: MARGIN, y: y - 10, size: SIZE, font, color: MUTED });
    y -= ROW;
  }

  y -= 16;
  if (y - ROW * 5 < MARGIN + 14) newPage();
  page.drawText("Totais por categoria", { x: MARGIN, y: y - 12, size: 12, font: bold, color: INK });
  y -= 22;
  const t = report.totals;
  table(
    [
      { title: "Categoria", width: 230 },
      { title: "Previsto", width: 135, right: true },
      { title: "Gasto", width: 135, right: true },
      { title: "Pago", width: 135, right: true },
      { title: "A pagar", width: 135, right: true },
    ],
    report.categories.map((c) => [c.name, formatBRL(c.plannedCents), formatBRL(c.spentCents), formatBRL(c.paidCents), formatBRL(c.pendingCents)]),
    ["Total", formatBRL(t.plannedCents), formatBRL(t.spentCents), formatBRL(t.paidCents), formatBRL(t.pendingCents)],
  );

  const pages = doc.getPages();
  pages.forEach((p, i) => {
    const label = `Página ${i + 1} de ${pages.length}`;
    p.drawText(label, { x: PAGE[0] - MARGIN - font.widthOfTextAtSize(label, 8), y: MARGIN - 14, size: 8, font, color: MUTED });
  });

  return doc.save();
}
