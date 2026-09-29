import ExcelJS from "exceljs";
import { inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { createPdfReport } from "../../../src/modules/reports/pdf";
import { createXlsxReport } from "../../../src/modules/reports/xlsx";
import { REPORT_DIMENSION_FILTER_NOTICE } from "../../../src/modules/reports/types";
import type { ReportDocument } from "../../../src/modules/reports/types";

const report = {
  templateVersion: "1",
  work: { id: "45000000-0000-4000-8000-000000000001", name: "Casa da família" },
  generatedAt: "2026-09-28T12:00:00.000Z",
  filters: { from: "2026-09-01", to: "2026-09-28" },
  dimensionFiltersApplied: { events: true, recognizedCostsAndCommitments: true, eventCommitmentAndRecognition: true, eventPaidAndCash: false, payables: false, supplierPaidAndCash: false },
  summary: {
    asOf: "2026-09-28",
    budgetInitial: null,
    budgetCurrent: null,
    recognized: { construction: "9223372036854775807", land: "0", documentation: "0", financing: "0", other: "0", total: "9223372036854775807" },
    commitmentOpen: { construction: "0", land: "0", documentation: "0", financing: "0", other: "0", total: "0" },
    paidCents: "0", payableCents: "0", creditedCents: "0", cashBalanceCents: "0", loanPrincipalOutstandingCents: "0", availableSupplierCreditCents: "0",
    budgetVarianceConstructionCents: null, estimatedFinalConstructionCents: null, estimatedFinalVarianceConstructionCents: null,
    forecastStatus: "partial", forecastAsOf: null,
    monthly: [{ month: "2026-09", recognizedCents: "9223372036854775807", paidCents: "0" }],
    categories: [{ id: "45000000-0000-4000-8000-000000000003", name: "Materiais", recognizedCents: "9223372036854775807" }],
    upcoming: [], recent: [],
    alerts: { overdueInstallments: 0, overdueCents: "0", next30DaysCents: "0", cashShortfallNext30DaysCents: "0", constructionOverBudget: false },
  },
  events: [{
    id: "45000000-0000-4000-8000-000000000002", eventId: "45000000-0000-4000-8000-000000000002", occurredOn: "2026-09-28",
    type: "record_expense", description: "Compra de material", counterparty: "Loja", commitmentCents: "9223372036854775807",
    recognizedCents: "9223372036854775807", paidCents: "0", cashCents: "0",
  }],
  costDimensions: {
    stages: [
      { id: "45000000-0000-4000-8000-000000000004", name: "Fundação", recognizedCents: "300" },
      { id: null, name: "Sem etapa", recognizedCents: "200" },
    ],
    environments: [
      { id: "45000000-0000-4000-8000-000000000005", name: "Sala", recognizedCents: "300" },
      { id: null, name: "Sem ambiente", recognizedCents: "200" },
    ],
  },
  payables: {
    rows: [{
      installmentId: "45000000-0000-4000-8000-000000000006", obligationId: "45000000-0000-4000-8000-000000000007",
      dueOn: "2026-09-28", description: "+SUM(1;1)", counterpartyId: "45000000-0000-4000-8000-000000000008",
      counterparty: "=Fornecedor", originalCents: "1500", adjustedCents: "0", settledCents: "500",
      remainingCents: "1000", status: "open" as const,
    }], count: 1, remainingCents: "1000", openCents: "1000", settledCents: "500", truncated: false,
  },
  suppliers: {
    rows: [{ counterpartyId: "45000000-0000-4000-8000-000000000008", name: "@Fornecedor",
      recognizedCents: "1500", commitmentCents: "1500", payableCents: "1000", paidCents: "500", cashCents: "-500" }],
    count: 1, recognizedCents: "1500", commitmentCents: "1500", payableCents: "1000", paidCents: "500", cashCents: "-500", truncated: false,
  },
  professionals: {
    rows: [{ counterpartyId: "45000000-0000-4000-8000-000000000009", name: "-Profissional",
      specialty: "@Pintura", recognizedCents: "0", commitmentCents: "0", payableCents: "0", paidCents: "0", cashCents: "0" }],
    count: 1, recognizedCents: "0", commitmentCents: "0", payableCents: "0", paidCents: "0", cashCents: "0", truncated: false,
  },
} as ReportDocument & { costDimensions: { stages: { id: string | null; name: string; recognizedCents: string }[]; environments: { id: string | null; name: string; recognizedCents: string }[] } };

function readPdfTextStreams(bytes: Uint8Array) {
  const pdf = Buffer.from(bytes);
  const marker = Buffer.from("stream");
  const endMarker = Buffer.from("endstream");
  const text: string[] = [];
  let cursor = 0;
  while (true) {
    const markerIndex = pdf.indexOf(marker, cursor);
    if (markerIndex < 0) break;
    let start = markerIndex + marker.length;
    if (pdf[start] === 13 && pdf[start + 1] === 10) start += 2;
    else if (pdf[start] === 10) start += 1;
    const end = pdf.indexOf(endMarker, start);
    if (end < 0) break;
    let stream = pdf.subarray(start, end);
    if (stream.at(-1) === 10) stream = stream.subarray(0, -1);
    if (stream.at(-1) === 13) stream = stream.subarray(0, -1);
    try { stream = inflateSync(stream); } catch { /* Uncompressed stream. */ }
    text.push(stream.toString("latin1"));
    cursor = end + endMarker.length;
  }
  return text.join("\n");
}

describe("financial report files", () => {
  it("writes cent values as exact text cells in a real XLSX workbook", async () => {
    const bytes = await createXlsxReport(report);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(Buffer.from(bytes) as unknown as Parameters<typeof workbook.xlsx.load>[0]);

    const summary = workbook.getWorksheet("Resumo financeiro");
    const activity = workbook.getWorksheet("Eventos financeiros");
    const monthly = workbook.getWorksheet("Despesas mensais - 12 meses");
    const categories = workbook.getWorksheet("10 maiores categorias");
    const stages = workbook.getWorksheet("Gastos por etapa");
    const environments = workbook.getWorksheet("Gastos por ambiente");
    const payables = workbook.getWorksheet("Contas a pagar");
    const suppliers = workbook.getWorksheet("Fornecedores");
    const professionals = workbook.getWorksheet("Profissionais");
    const realizedRow = summary?.getColumn(1).values.findIndex((value) => value === "Custo realizado da construção");
    const domains = workbook.getWorksheet("Investimento por finalidade");
    expect(summary?.getCell("B" + realizedRow).value).toBe("9223372036854775807");
    expect(activity?.getCell("F2").value).toBe("9223372036854775807");
    expect(monthly?.getCell("B2").value).toBe("9223372036854775807");
    expect(categories?.getCell("C2").value).toBe("9223372036854775807");
    expect(domains?.getCell("D2").value).toBe("9223372036854775807");
    expect(stages?.getCell("B2").value).toBe("300");
    expect(stages?.getCell("A3").value).toBe("Sem etapa");
    expect(stages?.getCell("B3").value).toBe("200");
    expect(environments?.getCell("B2").value).toBe("300");
    expect(environments?.getCell("A3").value).toBe("Sem ambiente");
    expect(environments?.getCell("B3").value).toBe("200");
    expect(payables?.getCell("H4").value).toBe("1000");
    expect(payables?.getCell("A4").value).toBe("2026-09-28");
    expect(payables?.getCell("G3").value).toBe("Liquidado (centavos)");
    expect(suppliers?.getCell("B3").value).toBe("1500");
    expect(professionals?.getCell("C3").value).toBe("0");
    for (const cell of [payables?.getCell("C4"), payables?.getCell("D4"), suppliers?.getCell("A3"), professionals?.getCell("A3"), professionals?.getCell("B3")]) {
      expect(cell?.type).toBe(ExcelJS.ValueType.String);
      expect(cell?.formula).toBeUndefined();
      expect(cell?.hyperlink).toBeUndefined();
    }
  });

  it("creates a valid PDF document for the filtered report", async () => {
    const bytes = await createPdfReport(report);
    const text = Buffer.from(bytes).toString("latin1");
    expect(text.startsWith("%PDF-1.3")).toBe(true);
    expect(text.includes("%%EOF")).toBe(true);
    const content = readPdfTextStreams(bytes);
    expect(content.toLowerCase()).toContain("46756e6461e7e36f");
    expect(content.toLowerCase()).toContain("53656d20616d6269656e7465");
  });

  it("writes negative amounts with an ASCII minus the standard PDF font can encode", async () => {
    const negativeReport = { ...report, summary: { ...report.summary, cashBalanceCents: "-500" } };
    const content = readPdfTextStreams(await createPdfReport(negativeReport)).toLowerCase();
    // "-R$ 5,00" in the hex text operators pdfkit writes.
    expect(content).toContain("2d522420352c3030");
  });

  it("explains dimension-filter scope in exports and labels installment credits as settled", async () => {
    const filteredReport = { ...report, filters: { ...report.filters, categoryId: "45000000-0000-4000-8000-000000000010" } };
    const pdf = Buffer.from(await createPdfReport(filteredReport));
    const pdfContent = readPdfTextStreams(new Uint8Array(pdf)).toLowerCase();
    expect(pdfContent).toContain("6c697175696461646f");
    expect(pdfContent).toContain("4f20636f6d7072");

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(Buffer.from(await createXlsxReport(filteredReport)) as unknown as Parameters<typeof workbook.xlsx.load>[0]);
    expect(workbook.getWorksheet("Resumo financeiro")?.getColumn(1).values.some((value) =>
      typeof value === "string" && value.includes(REPORT_DIMENSION_FILTER_NOTICE),
    )).toBe(true);
  });
});
