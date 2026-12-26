import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createScenario, type Scenario } from "../helpers/scenario";
import { createInvite, acceptInvite } from "@/modules/sharing/service";
import { getWorkAccess } from "@/modules/sharing/access";
import { attachReceipt } from "@/modules/expenses/receipts";
import { saveExpense } from "@/modules/expenses/service";

const PNG = Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", "base64"));

describe("lançador", () => {
  let s: Scenario;
  beforeAll(async () => { s = await createScenario(); });
  afterAll(async () => { await s?.cleanup(); });

  async function inviteB(role: "viewer" | "launcher") {
    const invite = await createInvite(s.userA.client, s.workA, role);
    if (!invite.ok) throw new Error(invite.error);
    const accepted = await acceptInvite(s.userB.client, invite.data.token);
    if (!accepted.ok) throw new Error(accepted.error);
  }

  it("convite recusa papel fora de viewer e launcher", async () => {
    expect((await createInvite(s.userA.client, s.workA, "owner")).ok).toBe(false);
  });

  it("lança com owner_id do dono, vê só o que lançou e não vê orçamento", async () => {
    await inviteB("launcher");
    expect(await getWorkAccess(s.userB.client, s.userB.id, s.workA)).toEqual({ role: "launcher", ownerId: s.userA.id });
    const own = await saveExpense(s.userA.client, s.userA.id, {
      workId: s.workA, categoryId: s.categoryA, occurredOn: "2026-10-09", amountCents: 9900, description: "Despesa do dono", paid: true,
    });
    expect(own.ok).toBe(true);
    const planned = await s.userA.client.from("budget_items").insert({ owner_id: s.userA.id, work_id: s.workA, category_id: s.categoryA, planned_cents: 50000 });
    expect(planned.error).toBeNull();
    const saved = await saveExpense(s.userB.client, s.userA.id, {
      workId: s.workA, categoryId: s.categoryA, occurredOn: "2026-10-10", amountCents: 1500, description: "Cimento do mestre", paid: false, dueOn: "2026-10-10",
    });
    expect(saved.ok).toBe(true);
    const paidByLauncher = await saveExpense(s.userB.client, s.userA.id, {
      workId: s.workA, categoryId: s.categoryA, occurredOn: "2026-10-10", amountCents: 1600, description: "Já paguei", paid: true,
    });
    // o banco recusa (paid_locked); o serviço não traduz esse erro na criação, só a ação coage paid antes
    expect(paidByLauncher.ok).toBe(false);
    const rows = await s.userB.client.from("expenses").select("description, owner_id, created_by").eq("work_id", s.workA);
    expect(rows.data).toEqual([{ description: "Cimento do mestre", owner_id: s.userA.id, created_by: s.userB.id }]);
    const budget = await s.userB.client.from("budget_items").select("id").eq("work_id", s.workA);
    expect(budget.data).toEqual([]);
    // controles positivos: o dono vê as duas despesas e o orçamento
    const ownerRows = await s.userA.client.from("expenses").select("description").eq("work_id", s.workA);
    expect(ownerRows.data?.map((r) => r.description).sort()).toEqual(["Cimento do mestre", "Despesa do dono"]);
    const ownerBudget = await s.userA.client.from("budget_items").select("id").eq("work_id", s.workA);
    expect(ownerBudget.data).toHaveLength(1);
  });

  it("reenvio com a mesma creationKey não duplica", async () => {
    const input = { workId: s.workA, categoryId: s.categoryA, occurredOn: "2026-10-10", amountCents: 700, description: "Offline", paid: false, dueOn: "2026-10-10", creationKey: crypto.randomUUID() };
    const a = await saveExpense(s.userB.client, s.userA.id, input);
    const b = await saveExpense(s.userB.client, s.userA.id, input);
    expect(a.ok && b.ok && a.data.id === b.data.id).toBe(true);
  });

  it("lançador anexa e reenvia a nota, mas não troca o arquivo depois que o dono paga", async () => {
    const saved = await saveExpense(s.userB.client, s.userA.id, {
      workId: s.workA, categoryId: s.categoryA, occurredOn: "2026-10-11", amountCents: 2500, description: "Areia com nota", paid: false, dueOn: "2026-10-11",
    });
    if (!saved.ok) throw new Error(saved.error);
    const attached = await attachReceipt(s.userB.client, s.userA.id, saved.data.id, { bytes: PNG, mimeType: "image/png" });
    expect(attached.ok).toBe(true);
    const receipt = await s.userA.client.from("receipts").select("storage_path").eq("expense_id", saved.data.id).single();
    const path = receipt.data!.storage_path;
    const bucket = s.userB.client.storage.from("receipts");
    const replace = () => bucket.upload(path, new Uint8Array([...PNG, 0]), { contentType: "image/png", upsert: true });
    expect((await replace()).error).toBeNull();

    expect((await s.userA.client.from("expenses").update({ paid: true }).eq("id", saved.data.id)).error).toBeNull();
    expect((await replace()).error).not.toBeNull();
    expect((await bucket.move(path, `${path}.bak`)).error).not.toBeNull();
    // anexar nota nova depois de paga continua permitido
    expect((await attachReceipt(s.userB.client, s.userA.id, saved.data.id, { bytes: PNG, mimeType: "image/png" })).ok).toBe(true);
  });

  it("removido, o lançador deixa de ver a obra", async () => {
    await s.userA.client.from("work_members").delete().eq("work_id", s.workA).eq("user_id", s.userB.id);
    expect(await getWorkAccess(s.userB.client, s.userB.id, s.workA)).toBeNull();
  });
});
