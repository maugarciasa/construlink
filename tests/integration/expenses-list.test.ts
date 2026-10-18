import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createScenario, type Scenario } from "../helpers/scenario";
import { listCounterparties, listExpenses, listExpensesPage } from "@/modules/expenses/service";

// Acima do teto de 1000 linhas por resposta do PostgREST: a lista precisa vir inteira.
const TOTAL = 1_050;

describe("listagem de despesas sem corte de 1000 linhas", () => {
  let s: Scenario;
  let workId: string;

  beforeAll(async () => {
    s = await createScenario();
    const work = await s.userA.client.from("works").insert({ owner_id: s.userA.id, name: "Obra longa" }).select("id").single();
    if (work.error) throw work.error;
    workId = work.data.id;
    const category = await s.userA.client
      .from("categories")
      .insert({ owner_id: s.userA.id, work_id: workId, name: "Materiais", kind: "material", position: 0 })
      .select("id")
      .single();
    if (category.error) throw category.error;
    const rows = Array.from({ length: TOTAL }, (_, i) => ({
      owner_id: s.userA.id,
      work_id: workId,
      category_id: category.data.id,
      occurred_on: "2026-10-01",
      amount_cents: 100,
      description: `Compra ${i}`,
      counterparty: `Fornecedor ${i}`,
    }));
    for (let i = 0; i < rows.length; i += 500) {
      const res = await s.userA.client.from("expenses").insert(rows.slice(i, i + 500));
      if (res.error) throw res.error;
    }
  }, 60_000);

  afterAll(async () => { await s?.cleanup(); });

  it("listExpenses devolve todas as despesas, sem repetição", async () => {
    const rows = await listExpenses(s.userA.client, workId, {});
    expect(rows).toHaveLength(TOTAL);
    expect(new Set(rows?.map((r) => r.id)).size).toBe(TOTAL);
  });

  it("filtros de mês e situação continuam valendo sobre a lista inteira", async () => {
    expect(await listExpenses(s.userA.client, workId, { month: "2026-10" })).toHaveLength(TOTAL);
    expect(await listExpenses(s.userA.client, workId, { month: "2026-09" })).toEqual([]);
    expect(await listExpenses(s.userA.client, workId, { situation: "a-pagar" })).toEqual([]);
  });

  it("pagina no banco, agrega além de 1000 e preserva ordenação e clamp", async () => {
    const all = await listExpenses(s.userA.client, workId, {});
    const first = await listExpensesPage(s.userA.client, workId, {}, 1);
    const last = await listExpensesPage(s.userA.client, workId, {}, 999999);
    expect(first).toEqual({ expenses: all?.slice(0, 50), count: TOTAL, totalCents: TOTAL * 100, page: 1 });
    expect(last).toEqual({ expenses: all?.slice(1000), count: TOTAL, totalCents: TOTAL * 100, page: 21 });
    expect(await listExpensesPage(s.userA.client, workId, { month: "2026-09" }, 999)).toEqual({ expenses: [], count: 0, totalCents: 0, page: 1 });
    expect(await listExpensesPage(s.userB.client, workId, {}, 1)).toEqual({ expenses: [], count: 0, totalCents: 0, page: 1 });
  });

  it("listCounterparties traz nomes que estão além da primeira página", async () => {
    const names = await listCounterparties(s.userA.client, workId);
    expect(names).toHaveLength(TOTAL);
    expect(names).toContain(`Fornecedor ${TOTAL - 1}`);
  });
});
