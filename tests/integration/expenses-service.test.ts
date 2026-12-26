import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createScenario, type Scenario } from "../helpers/scenario";
import { attachReceipts } from "@/modules/expenses/receipts";
import { deleteCategory, deleteExpense, findPossibleDuplicate, listCounterparties, saveBudgetItem, saveCategory, saveExpense } from "@/modules/expenses/service";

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

  it("saveExpense with a category deleted in another tab says so, not 'Categoria tem despesas'", async () => {
    const cat = await saveCategory(s.userA.client, s.userA.id, { workId: s.workA, name: "Apagada", kind: "other" });
    if (!cat.ok) throw new Error("setup");
    expect((await deleteCategory(s.userA.client, cat.data.id)).ok).toBe(true);
    expect(await saveExpense(s.userA.client, s.userA.id, { ...base(), categoryId: cat.data.id })).toEqual({
      ok: false,
      error: "A categoria ou a obra não existe mais. Volte e abra a despesa de novo.",
    });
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

  describe("pago / a pagar e parcelas", () => {
    const groupRows = async (group: string) =>
      (await s.userA.client.from("expenses").select("amount_cents,description,paid,due_on,installment_number,installment_count,installment_group").eq("installment_group", group).order("installment_number")).data ?? [];
    const groupOf = async (id: string) =>
      ((await s.userA.client.from("expenses").select("installment_group").eq("id", id).single()).data?.installment_group ?? "") as string;

    it("saves an unpaid expense with due date; rejects unpaid without it", async () => {
      const ok = await saveExpense(s.userA.client, s.userA.id, { ...base(), description: "Boleto", paid: false, dueOn: "2026-11-10" });
      if (!ok.ok) throw new Error("setup");
      const row = await s.userA.client.from("expenses").select("paid,due_on").eq("id", ok.data.id).single();
      expect(row.data).toEqual({ paid: false, due_on: "2026-11-10" });
      expect((await saveExpense(s.userA.client, s.userA.id, { ...base(), paid: false })).ok).toBe(false);
    });

    it("splits installments exactly, with monthly dues and numbered descriptions", async () => {
      const res = await saveExpense(s.userA.client, s.userA.id, { ...base(), description: "Porta", amountCents: 10000, installments: 3, paid: false, dueOn: "2026-11-30" });
      if (!res.ok) throw new Error("setup");
      const rows = await groupRows(await groupOf(res.data.id));
      expect(rows.map((r) => r.amount_cents)).toEqual([3334, 3333, 3333]);
      expect(rows.reduce((a, r) => a + r.amount_cents, 0)).toBe(10000);
      expect(rows.map((r) => r.due_on)).toEqual(["2026-11-30", "2026-12-30", "2027-01-30"]);
      expect(rows.map((r) => r.description)).toEqual(["Porta (1/3)", "Porta (2/3)", "Porta (3/3)"]);
      expect(rows.every((r) => r.paid === false && r.installment_count === 3)).toBe(true);
    });

    it("uses occurredOn for dues when paid installments have no dueOn", async () => {
      const res = await saveExpense(s.userA.client, s.userA.id, { ...base(), description: "Piso", amountCents: 3000, installments: 2 });
      if (!res.ok) throw new Error("setup");
      const rows = await groupRows(await groupOf(res.data.id));
      expect(rows.map((r) => r.due_on)).toEqual(["2026-10-07", "2026-11-07"]);
      expect(rows.every((r) => r.paid)).toBe(true);
    });

    it("is all or nothing when installments fail", async () => {
      const res = await saveExpense(s.userA.client, s.userA.id, { ...base(), categoryId: s.categoryB, description: "Rollback", installments: 3 });
      expect(res.ok).toBe(false);
      const after = await s.userA.client.from("expenses").select("id").like("description", "Rollback (%");
      expect(after.data).toEqual([]);
    });

    it("saves installments when an emoji sits at the description cut point", async () => {
      const description = "a".repeat(193) + "😀";
      const res = await saveExpense(s.userA.client, s.userA.id, { ...base(), description, installments: 3, paid: false, dueOn: "2026-11-10" });
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      const rows = await groupRows(await groupOf(res.data.id));
      expect(rows).toHaveLength(3);
      expect(rows.every((r) => r.description.isWellFormed() && r.description.length <= 200)).toBe(true);
    });

    it("returns an error, not an exception, when the due dates pass the supported years", async () => {
      const res = await saveExpense(s.userA.client, s.userA.id, { ...base(), installments: 2, paid: false, dueOn: "9999-12-31" });
      expect(res).toEqual({ ok: false, error: "Vencimento fora do período aceito" });
    });

    it("refuses new expenses in an archived work, but still edits existing ones", async () => {
      const before = await saveExpense(s.userA.client, s.userA.id, { ...base(), description: "Antes de arquivar" });
      if (!before.ok) throw new Error("setup");
      await s.userA.client.from("works").update({ status: "archived" }).eq("id", s.workA);
      try {
        expect((await saveExpense(s.userA.client, s.userA.id, base())).ok).toBe(false);
        expect((await saveExpense(s.userA.client, s.userA.id, { ...base(), installments: 2 })).ok).toBe(false);
        expect((await saveExpense(s.userA.client, s.userA.id, { ...base(), id: before.data.id, description: "Alterada depois de arquivar" })).ok).toBe(true);
      } finally {
        await s.userA.client.from("works").update({ status: "active" }).eq("id", s.workA);
      }
    });

    it("fails cleanly when the amount cannot be split", async () => {
      expect((await saveExpense(s.userA.client, s.userA.id, { ...base(), amountCents: 2, installments: 3 })).ok).toBe(false);
    });

    it("editing never recreates installments", async () => {
      const created = await saveExpense(s.userA.client, s.userA.id, { ...base(), description: "Edit", amountCents: 600, installments: 2 });
      if (!created.ok) throw new Error("setup");
      const edited = await saveExpense(s.userA.client, s.userA.id, { ...base(), id: created.data.id, description: "Edit (1/2)", amountCents: 700, installments: 5 });
      expect(edited.ok).toBe(false);
      const rows = await s.userA.client.from("expenses").select("id").like("description", "Edit%");
      expect(rows.data).toHaveLength(2);
    });

    it("resending the purchase after the photo failed leaves every installment intact", async () => {
      const purchase = { ...base(), description: "Janela", amountCents: 9000, installments: 3, paid: false, dueOn: "2026-11-15" };
      const created = await saveExpense(s.userA.client, s.userA.id, purchase);
      if (!created.ok) throw new Error("setup");
      const attached = await attachReceipts(s.userA.client, s.userA.id, created.data.id, [{ bytes: new Uint8Array([1]), mimeType: "text/plain" }]);
      expect(attached.ok).toBe(false);
      const group = await groupOf(created.data.id);
      const before = await groupRows(group);

      for (let attempt = 0; attempt < 2; attempt++) {
        const resent = await saveExpense(s.userA.client, s.userA.id, { ...purchase, id: created.data.id });
        expect(resent.ok).toBe(false);
      }
      expect((await s.userA.client.from("expenses").select("id").like("description", "Janela%")).data).toHaveLength(3);
      const after = await groupRows(group);
      expect(after).toEqual(before);
      expect(after.reduce((sum, r) => sum + r.amount_cents, 0)).toBe(9000);
      expect(after.map((r) => [r.amount_cents, r.description, r.due_on])).toEqual([
        [3000, "Janela (1/3)", "2026-11-15"],
        [3000, "Janela (2/3)", "2026-12-15"],
        [3000, "Janela (3/3)", "2027-01-15"],
      ]);
    });
  });

  describe("findPossibleDuplicate", () => {
    it("matches same amount+date (+counterparty case-insensitive), respects ignoreId and isolation", async () => {
      const made = await saveExpense(s.userA.client, s.userA.id, { ...base(), amountCents: 7777, occurredOn: "2026-09-01", counterparty: "Casa Silva", description: "Tinta" });
      if (!made.ok) throw new Error("setup");
      const p = { workId: s.workA, amountCents: 7777, occurredOn: "2026-09-01", counterparty: "Casa Silva" };
      expect(await findPossibleDuplicate(s.userA.client, p)).toEqual({ id: made.data.id, description: "Tinta" });
      expect(await findPossibleDuplicate(s.userA.client, { ...p, counterparty: "  casa SILVA " })).toEqual({ id: made.data.id, description: "Tinta" });
      expect(await findPossibleDuplicate(s.userA.client, { ...p, counterparty: undefined })).not.toBeNull();
      expect(await findPossibleDuplicate(s.userA.client, { ...p, counterparty: "Outro" })).toBeNull();
      expect(await findPossibleDuplicate(s.userA.client, { ...p, amountCents: 7778 })).toBeNull();
      expect(await findPossibleDuplicate(s.userA.client, { ...p, occurredOn: "2026-09-02" })).toEqual({ id: made.data.id, description: "Tinta" });
      expect(await findPossibleDuplicate(s.userA.client, { ...p, occurredOn: "2026-09-10" })).toBeNull();
      expect(await findPossibleDuplicate(s.userA.client, { ...p, occurredOn: "2026-09-02", counterparty: undefined })).toBeNull();
      expect(await findPossibleDuplicate(s.userA.client, { ...p, ignoreId: made.data.id })).toBeNull();
      expect(await findPossibleDuplicate(s.userB.client, p)).toBeNull();
    });

    it("compra parcelada também é comparada pelo total das parcelas", async () => {
      const made = await saveExpense(s.userA.client, s.userA.id, { ...base(), amountCents: 120_000, occurredOn: "2026-08-03", description: "Porta", paid: false, dueOn: "2026-08-10", installments: 3 });
      if (!made.ok) throw new Error(made.error);
      const p = { workId: s.workA, amountCents: 120_000, occurredOn: "2026-08-03", counterparty: "Depósito" };
      expect(await findPossibleDuplicate(s.userA.client, p)).toEqual({ id: made.data.id, description: "Porta (1/3)" });
      expect(await findPossibleDuplicate(s.userA.client, { ...p, amountCents: 80_000 })).toBeNull();
      expect(await findPossibleDuplicate(s.userA.client, { ...p, ignoreId: made.data.id })).toBeNull();
    });
  });
});
