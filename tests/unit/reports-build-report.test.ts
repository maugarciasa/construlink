import { describe, expect, it } from "vitest";
import { buildReport, dateRange, expenseStatus, neutralizeFormula, periodLabel, reportFileName, type ExpenseRow } from "@/modules/reports/build-report";
import { parseReportQuery } from "@/modules/reports/params";

const CAT_A = "11111111-1111-4111-8111-111111111111";
const CAT_B = "22222222-2222-4222-8222-222222222222";
const categories = [
  { id: CAT_A, name: "Materiais", planned_cents: 100_000 },
  { id: CAT_B, name: "Mão de obra", planned_cents: 0 },
];
const row = (over: Partial<ExpenseRow>): ExpenseRow => {
  const base = { occurred_on: "2026-10-01", amount_cents: 1000, description: "Item", counterparty: null, category_id: CAT_A, paid: true, due_on: null, ...over };
  return { paid_cents: base.paid ? base.amount_cents : 0, ...base, ...over };
};

describe("buildReport", () => {
  const expenses = [
    row({ amount_cents: 5000, description: "Cimento", counterparty: "Depósito" }),
    row({ amount_cents: 3000, paid: false, due_on: "2026-10-20" }),
    row({ amount_cents: 2000, paid: false, due_on: "2026-10-01", category_id: CAT_B }),
  ];
  const report = buildReport({ workName: "Casa", filters: {}, expenses, categories, today: "2026-10-07" });

  it("monta linhas com situação, vencimento e nomes", () => {
    expect(report.expenses.map((e) => e.status)).toEqual(["Paga", "A pagar", "Vencida"]);
    expect(report.expenses[0]).toMatchObject({ category: "Materiais", counterparty: "Depósito", dueOn: null });
    expect(report.expenses[1].dueOn).toBe("2026-10-20");
  });

  it("soma gasto, pago e a pagar por categoria e no total", () => {
    expect(report.categories).toEqual([
      { name: "Materiais", plannedCents: 100_000, spentCents: 8000, paidCents: 5000, pendingCents: 3000 },
      { name: "Mão de obra", plannedCents: 0, spentCents: 2000, paidCents: 0, pendingCents: 2000 },
    ]);
    expect(report.totals).toEqual({ plannedCents: 100_000, spentCents: 10_000, paidCents: 5000, pendingCents: 5000 });
  });

  it("filtro de categoria restringe o resumo e descreve os filtros", () => {
    const only = buildReport({ workName: "Casa", filters: { categoria: CAT_B, situacao: "a-pagar", de: "2026-09", ate: "2026-10" }, expenses: [expenses[2]], categories, today: "2026-10-07" });
    expect(only.categories.map((c) => c.name)).toEqual(["Mão de obra"]);
    expect(only.filterLabels).toEqual(["Categoria: Mão de obra", "Situação: A pagar"]);
    expect(only.periodLabel).toBe("09/2026 a 10/2026");
  });

  it("despesa parcial: pago é o pagamento efetivo e a pagar é o saldo", () => {
    const partial = buildReport({ workName: "Casa", filters: {}, categories, today: "2026-10-07", expenses: [
      row({ amount_cents: 15_000_000, paid: false, paid_cents: 3_000_000, description: "Pedreiro" }),
    ] });
    expect(partial.expenses[0]).toMatchObject({ status: "Parcialmente paga", amountCents: 15_000_000 });
    expect(partial.categories[0]).toMatchObject({ spentCents: 15_000_000, paidCents: 3_000_000, pendingCents: 12_000_000 });
    expect(partial.totals).toEqual({ plannedCents: 100_000, spentCents: 15_000_000, paidCents: 3_000_000, pendingCents: 12_000_000 });
  });

  it("não perde valores quando uma categoria não veio na leitura", () => {
    const result = buildReport({ workName: "Casa", filters: {}, categories: [], today: "2026-10-10", expenses: [
      row({ amount_cents: 12345 }),
      row({ amount_cents: 5000, paid: false }),
    ] });
    expect(result.totals).toEqual({ plannedCents: 0, spentCents: 17345, paidCents: 12345, pendingCents: 5000 });
  });
});

describe("período e situação", () => {
  it("dateRange cobre o mês final inteiro, inclusive em dezembro", () => {
    expect(dateRange({ de: "2026-03", ate: "2026-12" })).toEqual({ from: "2026-03-01", to: "2027-01-01" });
    expect(dateRange({ ate: "2026-02" })).toEqual({ from: undefined, to: "2026-03-01" });
    expect(dateRange({})).toEqual({ from: undefined, to: undefined });
  });
  it("periodLabel", () => {
    expect(periodLabel({})).toBe("Todo o período");
    expect(periodLabel({ de: "2026-10", ate: "2026-10" })).toBe("10/2026");
    expect(periodLabel({ de: "2026-10" })).toBe("A partir de 10/2026");
    expect(periodLabel({ ate: "2026-10" })).toBe("Até 10/2026");
  });
  it("expenseStatus mostra parcialmente paga sem vencer e vencida quando passa do prazo", () => {
    expect(expenseStatus(false, null, "2026-10-07", 30_000)).toBe("Parcialmente paga");
    expect(expenseStatus(false, "2026-10-20", "2026-10-07", 30_000)).toBe("Parcialmente paga");
    expect(expenseStatus(false, "2026-10-06", "2026-10-07", 30_000)).toBe("Vencida · parcial");
    expect(expenseStatus(false, "2026-10-06", "2026-10-07", 0)).toBe("Vencida");
  });
  it("expenseStatus usa a regra de vencida do app", () => {
    expect(expenseStatus(true, "2020-01-01", "2026-10-07")).toBe("Paga");
    expect(expenseStatus(false, null, "2026-10-07")).toBe("A pagar");
    expect(expenseStatus(false, "2026-10-07", "2026-10-07")).toBe("A pagar");
    expect(expenseStatus(false, "2026-10-06", "2026-10-07")).toBe("Vencida");
  });
});

describe("neutralizeFormula", () => {
  it("prefixa ' em texto que começa como fórmula", () => {
    for (const bad of ["=1+1", "+cmd", "-2", "@SUM(A1)", "\t=x"]) expect(neutralizeFormula(bad)).toBe(`'${bad}`);
    expect(neutralizeFormula("Cimento")).toBe("Cimento");
    expect(neutralizeFormula("")).toBe("");
  });
});

describe("reportFileName", () => {
  it("gera ASCII seguro", () => {
    expect(reportFileName("Casa da Praia — Ñandú", "xlsx", { de: "2026-01", ate: "2026-03" })).toBe("relatorio-Casa-da-Praia-Nandu-2026-01_a_2026-03.xlsx");
    const nasty = reportFileName('..\/"x"\r\n; filename=evil', "pdf");
    expect(nasty).toMatch(/^[A-Za-z0-9._-]+$/);
    expect(nasty).not.toContain("..");
  });
  it("cai em 'obra' e limita o tamanho", () => {
    expect(reportFileName("日本語", "pdf")).toBe("relatorio-obra.pdf");
    expect(reportFileName("a".repeat(300), "pdf").length).toBeLessThan(80);
  });
});

describe("parseReportQuery", () => {
  const q = (s: string) => parseReportQuery(new URLSearchParams(s));
  it("aceita parâmetros válidos e ignora vazios", () => {
    expect(q(`format=pdf&de=&ate=2026-10&categoria=${CAT_A}&situacao=pagas`)).toEqual({ ok: true, data: { format: "pdf", ate: "2026-10", categoria: CAT_A, situacao: "pagas" } });
  });
  it("rejeita formato, mês, uuid, situação e intervalo inválidos", () => {
    for (const bad of ["", "format=csv", "format=pdf&de=2026-13", "format=pdf&de=2026-1", "format=pdf&categoria=x", "format=pdf&situacao=todas", "format=xlsx&de=2026-10&ate=2026-09"]) {
      expect(q(bad).ok, bad).toBe(false);
    }
  });
});
