import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createScenario, type Scenario } from "../helpers/scenario";
import { TOO_MANY_ROWS_ERROR } from "@/modules/reports/build-report";
import { loadReportData } from "@/modules/reports/service";
import { saveExpense } from "@/modules/expenses/service";

describe("reports service", () => {
  let s: Scenario;
  beforeAll(async () => { s = await createScenario(); });
  afterAll(async () => { await s?.cleanup(); });

  const base = (over: Record<string, unknown> = {}) => ({ workId: s.workA, categoryId: s.categoryA, occurredOn: "2026-10-07", amountCents: 2500, description: "Cimento", ...over });

  it("devolve obra, categorias e despesas; aplica período, categoria e situação", async () => {
    await saveExpense(s.userA.client, s.userA.id, base({ occurredOn: "2026-08-15", description: "Agosto" }));
    await saveExpense(s.userA.client, s.userA.id, base({ occurredOn: "2026-10-31", description: "Outubro" }));
    await saveExpense(s.userA.client, s.userA.id, base({ occurredOn: "2026-11-01", description: "Novembro", paid: false, dueOn: "2026-11-10" }));

    const all = await loadReportData(s.userA.client, s.workA, {});
    expect(all.ok).toBe(true);
    if (!all.ok) return;
    expect(all.data.expenses.map((e) => e.description)).toEqual(["Agosto", "Outubro", "Novembro"]);
    expect(all.data.categories).toEqual([{ id: s.categoryA, name: "Materiais", planned_cents: 0 }]);

    const period = await loadReportData(s.userA.client, s.workA, { de: "2026-09", ate: "2026-10" });
    expect(period.ok && period.data.expenses.map((e) => e.description)).toEqual(["Outubro"]);

    const pending = await loadReportData(s.userA.client, s.workA, { situacao: "a-pagar" });
    expect(pending.ok && pending.data.expenses.map((e) => e.description)).toEqual(["Novembro"]);
    const paid = await loadReportData(s.userA.client, s.workA, { situacao: "pagas", categoria: s.categoryA });
    expect(paid.ok && paid.data.expenses).toHaveLength(2);
  });

  it("isola usuários: B não lê a obra de A", async () => {
    const res = await loadReportData(s.userB.client, s.workA, {});
    expect(res).toMatchObject({ ok: false, notFound: true });
  });

  it("acima de 5.000 despesas devolve erro claro em vez de cortar", async () => {
    const rows = Array.from({ length: 5001 }, (_, i) => ({
      owner_id: s.userA.id, work_id: s.workA, category_id: s.categoryA, occurred_on: "2026-01-01", amount_cents: 100 + i, description: `Massa ${i}`,
    }));
    for (let i = 0; i < rows.length; i += 1000) {
      const ins = await s.userA.client.from("expenses").insert(rows.slice(i, i + 1000));
      expect(ins.error).toBeNull();
    }
    expect(await loadReportData(s.userA.client, s.workA, { de: "2026-01", ate: "2026-01" })).toEqual({ ok: false, error: TOO_MANY_ROWS_ERROR });
    expect(TOO_MANY_ROWS_ERROR).toBe("Muitas despesas para exportar. Reduza o período.");
    // o mesmo conjunto cabe no limite quando o filtro reduz
    const ok = await loadReportData(s.userA.client, s.workA, { de: "2026-08", ate: "2026-08" });
    expect(ok.ok).toBe(true);
  });

  it("exatamente 5.000 despesas ainda exporta", async () => {
    await s.userA.client.from("expenses").delete().eq("work_id", s.workA).eq("description", "Massa 0");
    const res = await loadReportData(s.userA.client, s.workA, { de: "2026-01", ate: "2026-01" });
    expect(res.ok && res.data.expenses).toHaveLength(5000);
  });
});
