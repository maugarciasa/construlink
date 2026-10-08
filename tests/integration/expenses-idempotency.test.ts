import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { createScenario, type Scenario } from "../helpers/scenario";
import { saveExpense } from "@/modules/expenses/service";
import { createClient } from "@supabase/supabase-js";
import { getLocalCredentials } from "../helpers/scenario";

describe("expense creation retries", () => {
  let s: Scenario;
  beforeAll(async () => { s = await createScenario(); });
  afterAll(async () => { await s?.cleanup(); });
  const input = () => ({ creationKey: randomUUID(), workId: s.workA, categoryId: s.categoryA, occurredOn: "2026-10-07", amountCents: 7700, description: "Idempotent expense" });

  it("concurrent retries return one expense and preserve later edits", async () => {
    const command = input();
    const results = await Promise.all(Array.from({ length: 3 }, () => saveExpense(s.userA.client, s.userA.id, command)));
    expect(results.every((r) => r.ok)).toBe(true);
    expect(new Set(results.map((r) => r.ok && r.data.id)).size).toBe(1);
    const first = results[0];
    if (!first.ok) throw new Error(first.error);
    expect((await saveExpense(s.userA.client, s.userA.id, { ...command, id: first.data.id, amountCents: 9000 })).ok).toBe(true);
    expect(await saveExpense(s.userA.client, s.userA.id, command)).toEqual(first);
    const rows = await s.userA.client.from("expenses").select("amount_cents").eq("id", first.data.id);
    expect(rows.data).toEqual([{ amount_cents: 9000 }]);
    expect((await saveExpense(s.userA.client, s.userA.id, { ...command, amountCents: 10000 })).ok).toBe(false);
  });

  it("retries a whole installment purchase atomically without duplicating it", async () => {
    const command = { ...input(), paid: false, dueOn: "2026-11-10", installments: 3 };
    const first = await saveExpense(s.userA.client, s.userA.id, command);
    expect(first.ok).toBe(true);
    expect(await saveExpense(s.userA.client, s.userA.id, command)).toEqual(first);
    const rows = await s.userA.client.from("expenses").select("amount_cents").eq("work_id", s.workA).like("description", "Idempotent expense (%");
    expect(rows.data).toHaveLength(3);
    expect(rows.data?.reduce((sum, row) => sum + row.amount_cents, 0)).toBe(7700);
  });

  it("scopes the key to its owner and hides other owners' command records", async () => {
    const command = input();
    const first = await saveExpense(s.userA.client, s.userA.id, command);
    const second = await saveExpense(s.userB.client, s.userB.id, { ...command, workId: s.workB, categoryId: s.categoryB });
    expect(first.ok && second.ok && first.data.id !== second.data.id).toBe(true);
    const hidden = await s.userB.client.from("expense_creation_requests").select("creation_key").eq("owner_id", s.userA.id);
    expect(hidden.error).toBeNull();
    expect(hidden.data).toEqual([]);
  });

  it("rolls back every installment and the request if one row has a foreign category", async () => {
    const key = randomUUID();
    const row = { work_id: s.workA, category_id: s.categoryA, occurred_on: "2026-10-07", amount_cents: 100, description: "Rollback fixture", paid: false, due_on: "2026-11-10" };
    const before = await s.userA.client.from("expenses").select("id", { count: "exact", head: true }).eq("work_id", s.workA);
    const failed = await s.userA.client.rpc("create_expense_once", { p_creation_key: key, p_rows: [row, { ...row, category_id: s.categoryB }] });
    expect(failed.error?.code).toBe("23503");
    const after = await s.userA.client.from("expenses").select("id", { count: "exact", head: true }).eq("work_id", s.workA);
    expect(after.count).toBe(before.count);
    expect((await s.userA.client.from("expense_creation_requests").select("creation_key").eq("creation_key", key)).data).toEqual([]);
  });

  it("does not allow anonymous execution or creation in another owner's work", async () => {
    const c = getLocalCredentials();
    const anonymous = createClient(c.url, c.publishableKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const row = { work_id: s.workA, category_id: s.categoryA, occurred_on: "2026-10-07", amount_cents: 100, description: "Denied fixture", paid: true, due_on: null };
    expect((await anonymous.rpc("create_expense_once", { p_creation_key: randomUUID(), p_rows: [row] })).error?.code).toBe("42501");
    expect((await s.userB.client.rpc("create_expense_once", { p_creation_key: randomUUID(), p_rows: [row] })).error?.code).toBe("23503");
    expect((await s.userA.client.from("expenses").select("id").eq("description", "Denied fixture")).data).toEqual([]);
  });
});
