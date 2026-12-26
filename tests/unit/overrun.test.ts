import { describe, expect, it } from "vitest";
import { forecastCategoriesFromSummary, forecastCategory, forecastWork } from "@/modules/dashboard/overrun";
import { projectFinalCost } from "@/modules/dashboard/projection";

const ctx = { today: "2026-10-10", expectedEndOn: "2027-03-10" }; // 151 dias = 4,961 meses
const monthly = { "2026-07": 10_000, "2026-08": 10_000, "2026-09": 10_000 };

describe("forecastCategory", () => {
  it("projeta gasto + ritmo dos 3 últimos meses fechados × meses restantes", () => {
    const f = forecastCategory({ name: "Elétrica", plannedCents: 100_000, spentCents: 60_000, monthlyCents: monthly }, ctx);
    expect(f).toMatchObject({ projectedCents: 109_610, risk: "over", overByCents: 9_610 });
    expect(f.horizonMonths).toBeCloseTo(4.961, 3);
  });
  it("atenção a partir de 90% do previsto", () => {
    const f = forecastCategory({ name: "Elétrica", plannedCents: 120_000, spentCents: 60_000, monthlyCents: monthly }, ctx);
    expect(f.risk).toBe("watch"); // 109.610 ≥ 90% de 120.000
  });
  it("dentro do orçamento", () => {
    const f = forecastCategory({ name: "Elétrica", plannedCents: 200_000, spentCents: 60_000, monthlyCents: monthly }, ctx);
    expect(f).toMatchObject({ risk: "ok", overByCents: 0 });
  });
  it("já estourou: over mesmo sem ritmo", () => {
    const f = forecastCategory({ name: "Pintura", plannedCents: 50_000, spentCents: 70_000, monthlyCents: {} }, ctx);
    expect(f).toMatchObject({ risk: "over", projectedCents: 70_000, overByCents: 20_000 });
  });
  it("sem orçamento não inventa risco", () => {
    expect(forecastCategory({ name: "Outros", plannedCents: 0, spentCents: 5_000, monthlyCents: monthly }, ctx).risk).toBe("no-budget");
  });
  it("sem previsão de término usa 3 meses; término já passado usa 0", () => {
    expect(forecastCategory({ name: "A", plannedCents: 100_000, spentCents: 0, monthlyCents: monthly }, { today: "2026-10-10", expectedEndOn: null }).horizonMonths).toBe(3);
    expect(forecastCategory({ name: "A", plannedCents: 100_000, spentCents: 0, monthlyCents: monthly }, { today: "2026-10-10", expectedEndOn: "2026-09-01" }).horizonMonths).toBe(0);
  });
  it("o mês corrente não entra no ritmo (está incompleto)", () => {
    const f = forecastCategory({ name: "A", plannedCents: 1_000_000, spentCents: 0, monthlyCents: { ...monthly, "2026-10": 999_999 } }, ctx);
    expect(f.projectedCents).toBe(49_610); // 10.000/mês × 4,961
  });
});

describe("mesmo prazo da projeção da obra", () => {
  it("obra de uma categoria só: as duas contas dão o mesmo valor", () => {
    const end = { today: "2026-12-26", expectedEndOn: "2027-01-05" };
    const rows = ["2026-09", "2026-10", "2026-11"];
    const work = projectFinalCost({ spentCents: 900_000, months: rows.map((month) => ({ month: `${month}-01`, spentCents: 300_000 })), ...end });
    const category = forecastCategory({ name: "Única", plannedCents: 1_000_000, spentCents: 900_000, monthlyCents: Object.fromEntries(rows.map((m) => [m, 300_000])) }, end);
    expect(category.projectedCents).toBe(work?.projectedCents);
    expect(category.risk).toBe("watch");
  });
});

describe("forecastWork", () => {
  it("ordena estouros do maior para o menor, depois atenção, depois o resto", () => {
    const list = forecastWork([
      { name: "ok", plannedCents: 1_000_000, spentCents: 0, monthlyCents: monthly },
      { name: "pequeno", plannedCents: 100_000, spentCents: 60_000, monthlyCents: monthly },
      { name: "grande", plannedCents: 50_000, spentCents: 80_000, monthlyCents: monthly },
      { name: "sem", plannedCents: 0, spentCents: 1, monthlyCents: {} },
    ], ctx);
    expect(list.map((f) => f.name)).toEqual(["grande", "pequeno", "ok", "sem"]);
  });
});

describe("forecastCategoriesFromSummary", () => {
  it("projeta proporcionalmente ao gasto da categoria e histórico de meses", () => {
    const categories = [
      { name: "Estrutura", planned_cents: 99_000, spent_cents: 60_000 },
      { name: "Acabamento", planned_cents: 200_000, spent_cents: 40_000 },
    ];
    const months = [
      { month: "2026-07", spent_cents: 10_000 },
      { month: "2026-08", spent_cents: 10_000 },
      { month: "2026-09", spent_cents: 10_000 },
    ];
    const res = forecastCategoriesFromSummary(categories, months, ctx);
    expect(res).toHaveLength(2);
    // Total 100.000: Estrutura 60%, Acabamento 40%. Ritmo total 10.000/mês.
    // Estrutura: 6.000/mês × 4,961 + 60.000 = 89.766 (≥ 90% de 99.000 -> watch)
    expect(res[0].name).toBe("Estrutura");
    expect(res[0].risk).toBe("watch");
    expect(res[1].name).toBe("Acabamento");
    expect(res[1].risk).toBe("ok");
  });

  it("usa o ritmo real por category_id e ajusta janela quando há menos de 3 meses fechados", () => {
    const categories = [
      { category_id: "cat-1", name: "Estrutura", planned_cents: 100_000, spent_cents: 20_000 },
      { category_id: "cat-2", name: "Acabamento", planned_cents: 100_000, spent_cents: 80_000 },
    ];
    // Apenas 1 mês fechado (2026-09) com 20.000 só em Estrutura e 0 em Acabamento
    const months = [{ month: "2026-09", spent_cents: 20_000 }];
    const categoryMonths = [{ category_id: "cat-1", month: "2026-09", spent_cents: 20_000 }];
    const res = forecastCategoriesFromSummary(categories, months, ctx, categoryMonths);
    const estrutura = res.find((r) => r.name === "Estrutura");
    const acabamento = res.find((r) => r.name === "Acabamento");
    // Divisor real = 1 mês fechado -> ritmo Estrutura = 20.000/mês × 4,961 + 20.000 = 119.220 (over)
    expect(estrutura?.projectedCents).toBe(119_220);
    expect(estrutura?.risk).toBe("over");
    // Acabamento teve 0 em 2026-09 -> ritmo = 0, não herda rateio indevido
    expect(acabamento?.projectedCents).toBe(80_000);
    expect(acabamento?.risk).toBe("ok");
  });
});
