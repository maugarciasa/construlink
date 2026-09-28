import { describe, expect, it } from "vitest";
import { createCsvReport } from "../../../src/modules/reports/csv";
import type { ReportDocument } from "../../../src/modules/reports/types";

const huge = "9223372036854775807";
const report = {
  work: { id: "45000000-0000-4000-8000-000000000001", name: "=Obra; família" },
  generatedAt: "2026-09-28T12:00:00.000Z",
  filters: { from: "2026-09-01", to: "2026-09-28", stageId: "45000000-0000-4000-8000-000000000004" },
  summary: {
    asOf: "2026-09-28", budgetInitial: null, budgetCurrent: null,
    recognized: { construction: huge, land: "0", documentation: "0", financing: "0", other: "0", total: huge },
    commitmentOpen: { construction: "0", land: "0", documentation: "0", financing: "0", other: "0", total: "0" },
    paidCents: "0", payableCents: "0", creditedCents: "0", cashBalanceCents: "0", loanPrincipalOutstandingCents: "0", availableSupplierCreditCents: "0",
    budgetVarianceConstructionCents: null, estimatedFinalConstructionCents: null, estimatedFinalVarianceConstructionCents: null,
    forecastStatus: "partial", forecastAsOf: null,
    monthly: [{ month: "2026-09", recognizedCents: huge, paidCents: "0" }],
    categories: [{ id: "45000000-0000-4000-8000-000000000003", name: "+Categoria", recognizedCents: huge }],
    upcoming: [], recent: [],
    alerts: { overdueInstallments: 0, overdueCents: "0", next30DaysCents: "0", cashShortfallNext30DaysCents: "0", constructionOverBudget: false },
  },
  costDimensions: {
    stages: [{ id: null, name: "Sem etapa", recognizedCents: "200" }],
    environments: [{ id: null, name: "Sem ambiente", recognizedCents: "200" }],
  },
  events: [{
    id: "45000000-0000-4000-8000-000000000002", eventId: "45000000-0000-4000-8000-000000000002", occurredOn: "2026-09-28",
    type: "record_expense", description: "  =HYPERLINK(\"evil\")\ntexto;extra", counterparty: "@Fornecedor",
    commitmentCents: huge, recognizedCents: huge, paidCents: "0", cashCents: "0",
  }],
  eventsTruncated: true,
} satisfies ReportDocument;

function parseCsv(csv: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 1; i < csv.length; i++) {
    const char = csv[i];
    if (char === '"') {
      if (quoted && csv[i + 1] === '"') { cell += '"'; i++; }
      else quoted = !quoted;
    } else if (char === ";" && !quoted) {
      row.push(cell);
      cell = "";
    } else if (char === "\r" && !quoted) {
      expect(csv[i + 1]).toBe("\n");
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
      i++;
    } else {
      if (char === "\n" && !quoted) throw new Error("Bare LF outside quoted CSV cell");
      cell += char;
    }
  }
  expect(quoted).toBe(false);
  row.push(cell);
  rows.push(row);
  return rows;
}

describe("analytical CSV report", () => {
  it("exports the same filtered sections with exact cents and safe spreadsheet text", () => {
    const csv = createCsvReport(report);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain('relatorio;obra_nome;;"\'=Obra; família"');
    expect(csv).toContain("relatorio;filtro_de;2026-09-01");
    expect(csv).toContain("relatorio;filtro_etapa;45000000-0000-4000-8000-000000000004");
    expect(csv).toContain("indicador;Custo realizado da construção;");
    expect(csv).toContain("finalidade;Construção;");
    expect(csv).toContain("mensal;2026-09;");
    expect(csv).toContain("categoria;'+Categoria;");
    expect(csv).toContain("etapa;Sem etapa;");
    expect(csv).toContain("ambiente;Sem ambiente;");
    expect(csv).toContain("evento;2026-09-28;");
    expect(csv).toContain(huge);
    expect(csv).toContain('"\'  =HYPERLINK(""evil"")\ntexto;extra"');
    expect(csv).toContain("'@Fornecedor");
    expect(csv).toContain("relatorio;eventos_truncados;sim");
    expect(csv).toContain("relatorio;limite_eventos;5000");
    expect(csv).not.toContain("9.223372036854776e");
    expect(csv).toContain("\r\n");
    const rows = parseCsv(csv);
    expect(rows.every((row) => row.length === rows[0].length)).toBe(true);
    expect(rows.find((row) => row[0] === "indicador" && row[1] === "Custo realizado da construção")?.[4]).toBe(huge);
    expect(rows.find((row) => row[0] === "evento")?.[13]).toBe('\'  =HYPERLINK("evil")\ntexto;extra');
  });
});
