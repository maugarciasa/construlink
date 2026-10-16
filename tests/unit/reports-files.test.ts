import ExcelJS from "exceljs";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { buildReport } from "@/modules/reports/build-report";
import { buildPdf, EXPENSE_COLUMNS } from "@/modules/reports/pdf";
import { buildWorkbook } from "@/modules/reports/xlsx";

const CAT = "11111111-1111-4111-8111-111111111111";
const categories = [{ id: CAT, name: "Materiais", planned_cents: 100_000 }];
const make = (count: number, description = "Cimento") =>
  buildReport({
    workName: "Casa 🏠 da Praia",
    filters: { de: "2026-10", ate: "2026-10" },
    categories,
    today: "2026-10-07",
    expenses: Array.from({ length: count }, (_, i) => ({
      occurred_on: "2026-10-01", amount_cents: 12_345 + i, paid_cents: i % 2 === 0 ? 12_345 + i : 0, description: `${description} ${i}`, counterparty: "Depósito", category_id: CAT, paid: i % 2 === 0, due_on: i % 2 ? "2026-10-01" : null,
    })),
  });

describe("buildPdf: colunas", () => {
  it("a coluna Situação cabe 'Parcialmente paga (20/10)' sem cortar (a célula desconta 8pt de margem)", async () => {
    const font = await (await PDFDocument.create()).embedFont(StandardFonts.Helvetica);
    const situation = EXPENSE_COLUMNS.find((c) => c.title === "Situação");
    expect(situation).toBeDefined();
    expect(font.widthOfTextAtSize("Parcialmente paga (20/10)", 9) + 8).toBeLessThanOrEqual(situation!.width);
    expect(font.widthOfTextAtSize("Vencida · parcial (20/10)", 9) + 8).toBeLessThanOrEqual(situation!.width);
  });
  it("a coluna Descrição tem pelo menos 200pt e cabe uma parcela típica sem cortar", async () => {
    const font = await (await PDFDocument.create()).embedFont(StandardFonts.Helvetica);
    const description = EXPENSE_COLUMNS.find((c) => c.title === "Descrição");
    expect(description!.width).toBeGreaterThanOrEqual(200);
    expect(font.widthOfTextAtSize("Pedreiro empreitada (12/24)", 9) + 8).toBeLessThanOrEqual(description!.width);
  });
  it("as colunas somam 706pt (área útil da página)", () => {
    expect(EXPENSE_COLUMNS.reduce((sum, c) => sum + c.width, 0)).toBe(706);
  });
});

describe("buildWorkbook", () => {
  it("gera as abas Despesas e Resumo com valores numéricos e fórmulas neutralizadas", async () => {
    const report = make(2);
    report.expenses[0].description = "=HYPERLINK(\"http://x\")";
    const book = new ExcelJS.Workbook();
    await book.xlsx.load((await buildWorkbook(report)) as unknown as ArrayBuffer);
    expect(book.worksheets.map((s) => s.name)).toEqual(["Despesas", "Resumo"]);

    const sheet = book.getWorksheet("Despesas")!;
    expect(sheet.getRow(1).values).toEqual([undefined, "Data", "Descrição", "Categoria", "Fornecedor", "Valor", "Situação", "Vencimento"]);
    expect(sheet.getCell("B2").value).toBe("'=HYPERLINK(\"http://x\")");
    expect(sheet.getCell("E2").value).toBe(123.45);
    expect(sheet.getCell("E2").numFmt).toContain("#,##0.00");
    expect(sheet.getCell("A2").value).toEqual(new Date("2026-10-01T00:00:00Z"));
    expect(sheet.getCell("F3").value).toBe("Vencida");
    expect(sheet.getCell("B4").value).toBe("Total");
    expect(sheet.getCell("E4").value).toBeCloseTo(246.91, 2);

    const summary = book.getWorksheet("Resumo")!;
    expect(summary.getRow(1).values).toEqual([undefined, "Categoria", "Previsto", "Gasto", "Pago", "A pagar"]);
    expect(summary.getRow(2).values).toEqual([undefined, "Materiais", 1000, 246.91, 123.45, 123.46]);
  });
});

describe("buildPdf", () => {
  it("gera um PDF válido, tolera caracteres fora do Latin-1 e pagina muitas linhas", async () => {
    const bytes = await buildPdf(make(120, "Descrição longa com acentuação e emoji 🚧 ".repeat(3)), "2026-10-07");
    expect(Buffer.from(bytes.subarray(0, 5)).toString("latin1")).toBe("%PDF-");
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBeGreaterThan(1);
  });
  it("gera 1 página para relatório vazio", async () => {
    const doc = await PDFDocument.load(await buildPdf(make(0), "2026-10-07"));
    expect(doc.getPageCount()).toBe(1);
  });
});
