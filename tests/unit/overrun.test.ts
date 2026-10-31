import { describe, expect, it } from "vitest";
import { forecastCategory, forecastWork } from "@/modules/dashboard/overrun";

const ctx = { today: "2026-10-10", expectedEndOn: "2027-03-10" }; // 5 meses à frente
const monthly = { "2026-07": 10_000, "2026-08": 10_000, "2026-09": 10_000 };

describe("forecastCategory", () => {
  it("projeta gasto + ritmo dos 3 últimos meses fechados × meses restantes", () => {
    const f = forecastCategory({ name: "Elétrica", plannedCents: 100_000, spentCents: 60_000, monthlyCents: monthly }, ctx);
    expect(f).toMatchObject({ projectedCents: 110_000, risk: "over", overByCents: 10_000, horizonMonths: 5 });
  });
  it("atenção a partir de 90% do previsto", () => {
    const f = forecastCategory({ name: "Elétrica", plannedCents: 120_000, spentCents: 60_000, monthlyCents: monthly }, ctx);
    expect(f.risk).toBe("watch"); // 110.000 ≥ 90% de 120.000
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
    expect(f.projectedCents).toBe(50_000); // 10.000/mês × 5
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
