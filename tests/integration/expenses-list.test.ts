import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createScenario, type Scenario } from "../helpers/scenario";
import { listCounterparties, listExpensesFilteredPage } from "@/modules/expenses/service";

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

  it("as páginas juntas trazem todas as despesas, sem repetição", async () => {
    const ids: string[] = [];
    for (let page = 1; page <= 21; page++) {
      const rows = (await listExpensesFilteredPage(s.userA.client, workId, {}, page))?.expenses ?? [];
      expect(rows).toHaveLength(50);
      ids.push(...rows.map((r) => r.id));
    }
    expect(new Set(ids).size).toBe(TOTAL);
  });

  it("filtros de mês e situação continuam valendo sobre a lista inteira", async () => {
    const count = async (filters: Parameters<typeof listExpensesFilteredPage>[2]) => (await listExpensesFilteredPage(s.userA.client, workId, filters))?.count;
    expect(await count({ month: "2026-10" })).toBe(TOTAL);
    expect(await count({ month: "2026-09" })).toBe(0);
    expect(await count({ situation: "a-pagar" })).toBe(0);
  });

  it("pagina no banco, agrega além de 1000 e limita a página pedida", async () => {
    const first = await listExpensesFilteredPage(s.userA.client, workId, {}, 1);
    const last = await listExpensesFilteredPage(s.userA.client, workId, {}, 999999);
    expect(first).toEqual({ expenses: expect.any(Array), count: TOTAL, totalCents: TOTAL * 100, page: 1 });
    expect(last).toEqual({ expenses: expect.any(Array), count: TOTAL, totalCents: TOTAL * 100, page: 21 });
    expect(await listExpensesFilteredPage(s.userA.client, workId, { month: "2026-09" }, 999)).toEqual({ expenses: [], count: 0, totalCents: 0, page: 1 });
    expect(await listExpensesFilteredPage(s.userB.client, workId, {}, 1)).toEqual({ expenses: [], count: 0, totalCents: 0, page: 1 });
  });

  it("listCounterparties traz nomes que estão além da primeira página", async () => {
    const names = await listCounterparties(s.userA.client, workId);
    expect(names).toHaveLength(TOTAL);
    expect(names).toContain(`Fornecedor ${TOTAL - 1}`);
  });
});
