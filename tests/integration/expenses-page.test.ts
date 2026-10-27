import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createScenario, type Scenario } from "../helpers/scenario";
import { listExpenses, listExpensesPage, saveExpense } from "@/modules/expenses/service";
import { registerPayment } from "@/modules/expenses/payments";
import { acceptInvite, createInvite } from "@/modules/sharing/service";

describe("expense page filters, ranking and caller RLS", () => {
  let s: Scenario;
  beforeAll(async () => { s = await createScenario(); });
  afterAll(async () => { await s?.cleanup(); });

  it("matches legacy filters and due/null/tie ordering with partial payments", async () => {
    const rows = [
      { description: "Paga", paid: true, due_on: null, partial: false },
      { description: "Urgente", paid: false, due_on: "2026-10-01", partial: false },
      { description: "Sem vencimento", paid: false, due_on: null, partial: true },
      { description: "Parcial paga", paid: false, due_on: "2026-10-02", partial: true },
      { description: "Parcial sem pagamento", paid: false, due_on: "2026-10-02", partial: true },
    ].map((r) => ({ ...r, owner_id: s.userA.id, work_id: s.workA, category_id: s.categoryA, amount_cents: 1000, occurred_on: "2026-10-01", created_at: "2026-10-01T12:00:00Z" }));
    const inserted = await s.userA.client.from("expenses").insert(rows).select("id, description");
    if (inserted.error) throw inserted.error;
    const partialId = inserted.data.find((r) => r.description === "Parcial paga")!.id;
    expect((await registerPayment(s.userA.client, { workId: s.workA, expenseId: partialId, requestKey: randomUUID(), amountCents: 200, paidOn: "2026-10-01" })).ok).toBe(true);
    // Sem filtro: 5 x 1000. Pagas: Paga 1000 + Parcial paga 200. A pagar: Urgente 1000 + Sem vencimento 1000 + Parcial paga 800 + Parcial sem pagamento 1000.
    const totals: Record<string, number> = { undefined: 5000, pagas: 1200, "a-pagar": 3800 };
    for (const situation of [undefined, "pagas", "a-pagar"] as const) {
      const filters = { month: "2026-10", categoryId: s.categoryA, situation };
      const all = await listExpenses(s.userA.client, s.workA, filters);
      const page = await listExpensesPage(s.userA.client, s.workA, filters, 1);
      expect(page).toEqual({ expenses: all, count: all!.length, totalCents: totals[String(situation)], page: 1 });
    }
    const paid = await listExpensesPage(s.userA.client, s.workA, { situation: "pagas" });
    expect(paid?.expenses.map((r) => r.description).sort()).toEqual(["Parcial paga", "Paga"].sort());
    const due = await listExpensesPage(s.userA.client, s.workA, { situation: "a-pagar" });
    expect(due?.expenses[0].description).toBe("Urgente");
    expect(due?.expenses.at(-1)?.description).toBe("Sem vencimento");
    expect(due?.expenses).toHaveLength(4);
    expect(await listExpensesPage(s.userA.client, s.workA, { categoryId: s.categoryB })).toEqual({ expenses: [], count: 0, totalCents: 0, page: 1 });
  });

  it("viewer sees the same totals; launcher sees only own rows and aggregates", async () => {
    const viewer = await s.addUser();
    const launcher = await s.addUser();
    for (const [user, role] of [[viewer, "viewer"], [launcher, "launcher"]] as const) {
      const invite = await createInvite(s.userA.client, s.workA, role);
      if (!invite.ok) throw new Error(invite.error);
      expect((await acceptInvite(user.client, invite.data.token)).ok).toBe(true);
    }
    expect(await listExpensesPage(viewer.client, s.workA, {})).toEqual(await listExpensesPage(s.userA.client, s.workA, {}));
    expect(await listExpensesPage(launcher.client, s.workA, {})).toEqual({ expenses: [], count: 0, totalCents: 0, page: 1 });
    const saved = await saveExpense(launcher.client, s.userA.id, { workId: s.workA, categoryId: s.categoryA, amountCents: 321, description: "Do lançador", occurredOn: "2026-10-01", paid: false, dueOn: "2026-10-01" });
    expect(saved.ok).toBe(true);
    const own = await listExpensesPage(launcher.client, s.workA, {}, 999);
    expect(own).toMatchObject({ count: 1, totalCents: 321, page: 1 });
    expect(own?.expenses.map((r) => r.description)).toEqual(["Do lançador"]);
    expect(await listExpensesPage(s.userB.client, s.workA, {})).toEqual({ expenses: [], count: 0, totalCents: 0, page: 1 });
    expect((await listExpensesPage(viewer.client, s.workA, {}))?.count).toBe(6);
  });
});
