import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createScenario, type Scenario } from "../helpers/scenario";
import { deleteCategory, deleteExpense, listCounterparties, saveBudgetItem, saveCategory, saveExpense } from "@/modules/expenses/service";

describe("expenses service", () => {
  let s: Scenario;
  beforeAll(async () => { s = await createScenario(); });
  afterAll(async () => { await s?.cleanup(); });

  const base = () => ({ workId: s.workA, categoryId: s.categoryA, occurredOn: "2026-10-07", amountCents: 2500, description: "Cimento", counterparty: "Depósito" });

  it("saveExpense creates, then edits by id", async () => {
    const created = await saveExpense(s.userA.client, s.userA.id, base());
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const edited = await saveExpense(s.userA.client, s.userA.id, { ...base(), id: created.data.id, amountCents: 9900, description: "Cimento CP-II" });
    expect(edited).toEqual({ ok: true, data: { id: created.data.id } });
    const row = await s.userA.client.from("expenses").select("amount_cents,description").eq("id", created.data.id).single();
    expect(row.data).toEqual({ amount_cents: 9900, description: "Cimento CP-II" });
  });

  it("saveExpense rejects invalid input before the DB", async () => {
    for (const bad of [{ ...base(), amountCents: 0 }, { ...base(), occurredOn: "2026-02-30" }, { ...base(), description: "  " }]) {
      expect((await saveExpense(s.userA.client, s.userA.id, bad)).ok).toBe(false);
    }
  });

  it("saveExpense rejects a category from another work/user", async () => {
    expect((await saveExpense(s.userA.client, s.userA.id, { ...base(), categoryId: s.categoryB })).ok).toBe(false);
  });

  it("saveExpense cannot touch another user's work or edit another user's expense", async () => {
    expect((await saveExpense(s.userB.client, s.userB.id, base())).ok).toBe(false);
    const mine = await saveExpense(s.userA.client, s.userA.id, base());
    if (!mine.ok) throw new Error("setup");
    const hijack = await saveExpense(s.userB.client, s.userB.id, { ...base(), workId: s.workB, categoryId: s.categoryB, id: mine.data.id });
    expect(hijack.ok).toBe(false);
    expect((await deleteExpense(s.userB.client, mine.data.id)).ok).toBe(false);
    expect((await s.userA.client.from("expenses").select("id").eq("id", mine.data.id)).data).toHaveLength(1);
  });

  it("deleteExpense removes it", async () => {
    const e = await saveExpense(s.userA.client, s.userA.id, base());
    if (!e.ok) throw new Error("setup");
    expect((await deleteExpense(s.userA.client, e.data.id)).ok).toBe(true);
    expect((await s.userA.client.from("expenses").select("id").eq("id", e.data.id)).data).toEqual([]);
  });

  it("saveCategory blocks duplicates; deleteCategory blocks with expenses", async () => {
    expect(await saveCategory(s.userA.client, s.userA.id, { workId: s.workA, name: "Materiais", kind: "material" })).toEqual({ ok: false, error: "Categoria já existe" });
    const cat = await saveCategory(s.userA.client, s.userA.id, { workId: s.workA, name: "Pintura", kind: "other" });
    expect(cat.ok).toBe(true);
    if (!cat.ok) return;
    expect((await saveCategory(s.userA.client, s.userA.id, { id: cat.data.id, workId: s.workA, name: "Pintura fina", kind: "other" })).ok).toBe(true);
    await saveExpense(s.userA.client, s.userA.id, { ...base(), categoryId: cat.data.id });
    expect(await deleteCategory(s.userA.client, cat.data.id)).toEqual({ ok: false, error: "Categoria tem despesas" });
  });

  it("deleteCategory removes an unused category", async () => {
    const cat = await saveCategory(s.userA.client, s.userA.id, { workId: s.workA, name: "Vazia", kind: "other" });
    if (!cat.ok) throw new Error("setup");
    expect((await deleteCategory(s.userA.client, cat.data.id)).ok).toBe(true);
  });

  it("saveBudgetItem upserts one row per category", async () => {
    expect((await saveBudgetItem(s.userA.client, s.userA.id, { workId: s.workA, categoryId: s.categoryA, plannedCents: 50000 })).ok).toBe(true);
    expect((await saveBudgetItem(s.userA.client, s.userA.id, { workId: s.workA, categoryId: s.categoryA, plannedCents: 70000 })).ok).toBe(true);
    const rows = await s.userA.client.from("budget_items").select("planned_cents").eq("category_id", s.categoryA);
    expect(rows.data).toEqual([{ planned_cents: 70000 }]);
    expect((await saveBudgetItem(s.userA.client, s.userA.id, { workId: s.workA, categoryId: s.categoryA, plannedCents: -1 })).ok).toBe(false);
  });

  it("totals view reflects spent and planned", async () => {
    const row = await s.userA.client.from("work_category_totals").select("spent_cents,planned_cents").eq("category_id", s.categoryA).single();
    expect(row.data?.planned_cents).toBe(70000);
    expect(row.data?.spent_cents).toBeGreaterThan(0);
  });

  it("listCounterparties returns distinct sorted names, scoped to the work", async () => {
    await saveExpense(s.userA.client, s.userA.id, { ...base(), counterparty: "Zé" });
    await saveExpense(s.userA.client, s.userA.id, { ...base(), counterparty: "Ana" });
    const list = await listCounterparties(s.userA.client, s.workA);
    expect(list).toEqual([...new Set(list)].sort((a, b) => a.localeCompare(b, "pt-BR")));
    expect(list).toContain("Ana");
    expect(await listCounterparties(s.userA.client, s.workB)).toEqual([]);
  });
});
