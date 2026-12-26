import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createScenario, type Scenario } from "../helpers/scenario";
import { loadPayables } from "@/modules/dashboard/service";
import { markExpensePaid, saveExpense } from "@/modules/expenses/service";
import { updateWorkExpectedEnd } from "@/modules/works/service";

describe("dashboard: a pagar, marcar como paga e previsão de término", () => {
  let s: Scenario;
  beforeAll(async () => { s = await createScenario(); });
  afterAll(async () => { await s?.cleanup(); });

  const today = "2026-10-07";
  it("includes pending expenses beyond the API's first 1000 rows", async () => {
    const work = await s.userA.client.from("works").insert({ owner_id: s.userA.id, name: "Large payables fixture" }).select("id").single();
    if (!work.data) throw new Error(work.error?.message);
    const category = await s.userA.client.from("categories").insert({ owner_id: s.userA.id, work_id: work.data.id, name: "Materials", kind: "material" }).select("id").single();
    if (!category.data) throw new Error(category.error?.message);
    const inserted = await s.userA.client.from("expenses").insert(Array.from({ length: 1001 }, (_, i) => ({ owner_id: s.userA.id, work_id: work.data.id, category_id: category.data!.id, occurred_on: today, amount_cents: 100, description: `Pending ${i}`, paid: false, due_on: "2026-10-01" })));
    expect(inserted.error).toBeNull();
    expect(await loadPayables(s.userA.client, work.data.id, today)).toMatchObject({ count: 1001, totalCents: 100100, overdue: expect.any(Array) });
  });
  const unpaid = (description: string, amountCents: number, dueOn: string, who: "A" | "B" = "A") => ({
    workId: who === "A" ? s.workA : s.workB,
    categoryId: who === "A" ? s.categoryA : s.categoryB,
    occurredOn: "2026-10-01",
    amountCents,
    description,
    paid: false,
    dueOn,
  });
  const save = async (input: ReturnType<typeof unpaid>, who: "A" | "B" = "A") => {
    const user = who === "A" ? s.userA : s.userB;
    const res = await saveExpense(user.client, user.id, input);
    if (!res.ok) throw new Error(`setup: ${res.error}`);
    return res.data.id;
  };

  it("loadPayables sums only unpaid expenses of the work, counts overdue, lists the next 7 days", async () => {
    await save(unpaid("Vencida", 1_000, "2026-10-01"));
    await save(unpaid("Hoje", 2_000, today));
    await save(unpaid("Longe", 4_000, "2026-12-01"));
    const paid = await saveExpense(s.userA.client, s.userA.id, { ...unpaid("Paga", 8_000, today), paid: true });
    expect(paid.ok).toBe(true);
    await save(unpaid("Do B", 16_000, today, "B"), "B");

    const a = await loadPayables(s.userA.client, s.workA, today);
    expect(a?.totalCents).toBe(7_000);
    expect(a?.count).toBe(3);
    expect(a?.overdue.map((e) => e.description)).toEqual(["Vencida"]);
    expect(a?.upcoming.map((e) => e.description)).toEqual(["Hoje"]);
  });

  it("loadPayables never sees another user's work", async () => {
    const leaked = await loadPayables(s.userB.client, s.workA, today);
    expect(leaked).toEqual({ totalCents: 0, count: 0, overdue: [], upcoming: [] });
  });

  it("markExpensePaid flips paid and moves the amount from pending to paid in the views", async () => {
    const id = await save(unpaid("Boleto", 3_000, "2026-10-20"));
    const before = await s.userA.client.from("work_category_totals").select("paid_cents,pending_cents").eq("category_id", s.categoryA).single();
    expect(await markExpensePaid(s.userA.client, id)).toEqual({ ok: true, data: undefined });
    const row = await s.userA.client.from("expenses").select("paid,due_on").eq("id", id).single();
    expect(row.data).toEqual({ paid: true, due_on: "2026-10-20" });
    const after = await s.userA.client.from("work_category_totals").select("paid_cents,pending_cents").eq("category_id", s.categoryA).single();
    expect(after.data?.paid_cents).toBe((before.data?.paid_cents ?? 0) + 3_000);
    expect(after.data?.pending_cents).toBe((before.data?.pending_cents ?? 0) - 3_000);
    // repeating is harmless
    expect((await markExpensePaid(s.userA.client, id)).ok).toBe(true);
  });

  it("undoing markExpensePaid restores the pending amount and the due date", async () => {
    const id = await save(unpaid("Engano", 2_500, "2026-10-21"));
    const totals = () => s.userA.client.from("work_category_totals").select("paid_cents,pending_cents").eq("category_id", s.categoryA).single();
    const before = (await totals()).data;
    expect((await markExpensePaid(s.userA.client, id)).ok).toBe(true);
    expect((await markExpensePaid(s.userB.client, id, false)).ok).toBe(false);
    expect((await markExpensePaid(s.userA.client, id, false)).ok).toBe(true);
    const row = await s.userA.client.from("expenses").select("paid,paid_cents,due_on").eq("id", id).single();
    expect(row.data).toEqual({ paid: false, paid_cents: 0, due_on: "2026-10-21" });
    expect((await totals()).data).toEqual(before);
  });

  it("markExpensePaid cannot touch another user's expense", async () => {
    const id = await save(unpaid("Só do A", 5_000, "2026-10-20"));
    expect((await markExpensePaid(s.userB.client, id)).ok).toBe(false);
    const row = await s.userA.client.from("expenses").select("paid").eq("id", id).single();
    expect(row.data?.paid).toBe(false);
  });

  it("updateWorkExpectedEnd sets, clears, rejects bad dates and respects ownership", async () => {
    const read = async () => (await s.userA.client.from("works").select("expected_end_on").eq("id", s.workA).single()).data?.expected_end_on;
    expect((await updateWorkExpectedEnd(s.userA.client, s.workA, { expectedEndOn: "2027-03-31" })).ok).toBe(true);
    expect(await read()).toBe("2027-03-31");
    expect((await updateWorkExpectedEnd(s.userA.client, s.workA, { expectedEndOn: "2027-02-30" })).ok).toBe(false);
    expect((await updateWorkExpectedEnd(s.userB.client, s.workA, { expectedEndOn: "2030-01-01" })).ok).toBe(false);
    expect(await read()).toBe("2027-03-31");
    expect((await updateWorkExpectedEnd(s.userA.client, s.workA, { expectedEndOn: "" })).ok).toBe(true);
    expect(await read()).toBeNull();
  });
});
