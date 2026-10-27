import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createScenario, type Scenario } from "../helpers/scenario";
import { attachReceipt, deleteExpenseWithReceipts, listReceipts } from "@/modules/expenses/receipts";
import { saveExpense } from "@/modules/expenses/service";
import { READ_ONLY_ERROR } from "@/modules/sharing/invite";
import { getWorkAccess } from "@/modules/sharing/access";
import {
  acceptInvite,
  createInvite,
  listMembers,
  listPendingInvites,
  removeMember,
  revokeInvite,
} from "@/modules/sharing/service";

// PNG 1x1
const PNG = Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", "base64"));

describe("sharing service", () => {
  let s: Scenario;
  let expenseA: string;

  beforeAll(async () => {
    s = await createScenario();
    const saved = await saveExpense(s.userA.client, s.userA.id, {
      workId: s.workA,
      categoryId: s.categoryA,
      occurredOn: "2026-10-01",
      amountCents: 12345,
      description: "Cimento",
    });
    if (!saved.ok) throw new Error(saved.error);
    expenseA = saved.data.id;
    const budget = await s.userA.client
      .from("budget_items")
      .insert({ owner_id: s.userA.id, work_id: s.workA, category_id: s.categoryA, planned_cents: 50000 });
    if (budget.error) throw budget.error;
    const receipt = await attachReceipt(s.userA.client, s.userA.id, expenseA, { bytes: PNG, mimeType: "image/png" });
    if (!receipt.ok) throw new Error(receipt.error);
  });
  afterAll(async () => { await s?.cleanup(); });

  it("B não vê a obra de A antes do convite", async () => {
    const work = await s.userB.client.from("works").select("id").eq("id", s.workA);
    expect(work.data).toEqual([]);
  });

  it("dono cria convite e B aceita, passando a ler obra, despesas, categorias, orçamento e notas", async () => {
    const invite = await createInvite(s.userA.client, s.workA, "viewer");
    expect(invite.ok).toBe(true);
    if (!invite.ok) return;
    expect(invite.data.path).toBe(`/convite/${invite.data.token}`);

    const pending = await listPendingInvites(s.userA.client, s.workA);
    expect(pending.ok && pending.data.map((i) => i.token)).toEqual([invite.data.token]);

    const accepted = await acceptInvite(s.userB.client, invite.data.token);
    expect(accepted).toEqual({ ok: true, data: { workId: s.workA } });

    const db = s.userB.client;
    expect((await db.from("works").select("id").eq("id", s.workA)).data).toHaveLength(1);
    expect((await db.from("expenses").select("id").eq("work_id", s.workA)).data).toHaveLength(1);
    expect((await db.from("categories").select("id").eq("work_id", s.workA)).data).toHaveLength(1);
    expect((await db.from("budget_items").select("planned_cents").eq("work_id", s.workA)).data).toEqual([{ planned_cents: 50000 }]);
    const receipts = await listReceipts(db, expenseA);
    expect(receipts.failed).toBe(false);
    expect(receipts.items).toHaveLength(1);
    expect(receipts.items[0].url).toMatch(/^http/);

    const members = await listMembers(s.userA.client, s.workA);
    expect(members.ok && members.data.map((m) => m.userId)).toEqual([s.userB.id]);
    expect(await listPendingInvites(s.userA.client, s.workA)).toEqual({ ok: true, data: [] });
  });

  it("B não escreve na obra compartilhada", async () => {
    const db = s.userB.client;
    expect((await getWorkAccess(db, s.userB.id, s.workA))?.role).toBe("viewer");
    expect((await getWorkAccess(s.userA.client, s.userA.id, s.workA))?.role).toBe("owner");

    const insert = await db
      .from("expenses")
      .insert({ owner_id: s.userB.id, work_id: s.workA, category_id: s.categoryA, amount_cents: 1, description: "x" });
    expect(insert.error).not.toBeNull();
    const insertAsOwner = await db
      .from("expenses")
      .insert({ owner_id: s.userA.id, work_id: s.workA, category_id: s.categoryA, amount_cents: 1, description: "x" });
    expect(insertAsOwner.error).not.toBeNull();

    const update = await db.from("expenses").update({ amount_cents: 1 }).eq("id", expenseA).select("id");
    expect(update.data ?? []).toEqual([]);
    const del = await db.from("expenses").delete().eq("id", expenseA).select("id");
    expect(del.data ?? []).toEqual([]);
    const work = await db.from("works").update({ name: "Hackeada" }).eq("id", s.workA).select("id");
    expect(work.data ?? []).toEqual([]);
    const budget = await db.from("budget_items").update({ planned_cents: 1 }).eq("work_id", s.workA).select("id");
    expect(budget.data ?? []).toEqual([]);
    const category = await db.from("categories").delete().eq("id", s.categoryA).select("id");
    expect(category.data ?? []).toEqual([]);
    const receipts = await db.from("receipts").delete().eq("expense_id", expenseA).select("id");
    expect(receipts.data ?? []).toEqual([]);

    expect((await deleteExpenseWithReceipts(db, expenseA)).ok).toBe(false);
    expect((await listReceipts(s.userA.client, expenseA)).items).toHaveLength(1);

    const still = await s.userA.client.from("expenses").select("amount_cents").eq("id", expenseA).single();
    expect(still.data?.amount_cents).toBe(12345);
  });

  it("B não cria convites, não vê convites nem remove membros da obra de A", async () => {
    const invite = await createInvite(s.userB.client, s.workA, "viewer");
    expect(invite).toEqual({ ok: false, error: READ_ONLY_ERROR });
    await createInvite(s.userA.client, s.workA, "viewer");
    const seen = await s.userB.client.from("work_invites").select("token").eq("work_id", s.workA);
    expect(seen.data).toEqual([]);
    const pending = await listPendingInvites(s.userB.client, s.workA);
    expect(pending.ok && pending.data).toEqual([]);
    const add = await s.userB.client.from("work_members").insert({ work_id: s.workA, user_id: s.userB.id });
    expect(add.error).not.toBeNull();
  });

  it("convite reusado, expirado, inexistente ou malformado falha", async () => {
    const used = await createInvite(s.userA.client, s.workA, "viewer");
    if (!used.ok) throw new Error(used.error);
    const c = await s.addUser();
    expect((await acceptInvite(c.client, used.data.token)).ok).toBe(true);
    const reused = await acceptInvite(s.userB.client, used.data.token);
    expect(reused.ok === false && reused.error).toMatch(/já foi usado/);

    // sem grant de update em work_invites: o dono grava direto um convite já vencido
    const expired = await s.userA.client
      .from("work_invites")
      .insert({ work_id: s.workA, expires_at: "2020-01-01T00:00:00Z" })
      .select("token")
      .single();
    if (expired.error) throw expired.error;
    const late = await acceptInvite(c.client, expired.data.token);
    expect(late.ok === false && late.error).toMatch(/expirou/);

    const missing = await acceptInvite(c.client, "00000000-0000-4000-8000-000000000000");
    expect(missing.ok === false && missing.error).toMatch(/inválido ou cancelado/);
    const malformed = await acceptInvite(c.client, "nao-e-uuid");
    expect(malformed.ok === false && malformed.error).toMatch(/inválido/);
  });

  it("dono não consome o próprio convite", async () => {
    const own = await createInvite(s.userA.client, s.workA, "viewer");
    if (!own.ok) throw new Error(own.error);
    const result = await acceptInvite(s.userA.client, own.data.token);
    expect(result.ok).toBe(false);
    const still = await listPendingInvites(s.userA.client, s.workA);
    expect(still.ok && still.data.some((i) => i.token === own.data.token)).toBe(true);
  });

  it("cancelar link impede o aceite", async () => {
    const invite = await createInvite(s.userA.client, s.workA, "viewer");
    if (!invite.ok) throw new Error(invite.error);
    expect((await revokeInvite(s.userB.client, invite.data.token)).ok).toBe(false);
    expect(await revokeInvite(s.userA.client, invite.data.token)).toEqual({ ok: true, data: undefined });
    const c = await s.addUser();
    const result = await acceptInvite(c.client, invite.data.token);
    expect(result.ok === false && result.error).toMatch(/inválido ou cancelado/);
  });

  it("terceiro usuário sem convite não vê nada", async () => {
    const c = await s.addUser();
    const db = c.client;
    expect((await db.from("works").select("id").eq("id", s.workA)).data).toEqual([]);
    expect((await db.from("expenses").select("id").eq("work_id", s.workA)).data).toEqual([]);
    expect((await db.from("categories").select("id").eq("work_id", s.workA)).data).toEqual([]);
    expect((await db.from("budget_items").select("id").eq("work_id", s.workA)).data).toEqual([]);
    expect((await db.from("receipts").select("id").eq("expense_id", expenseA)).data).toEqual([]);
    expect((await db.from("work_members").select("user_id").eq("work_id", s.workA)).data).toEqual([]);
    expect(await listReceipts(db, expenseA)).toEqual({ items: [], failed: false });
  });

  it("removido perde o acesso; só o dono remove", async () => {
    expect((await removeMember(s.userB.client, s.workA, s.userB.id)).ok).toBe(false);
    expect(await removeMember(s.userA.client, s.workA, s.userB.id)).toEqual({ ok: true, data: undefined });
    const db = s.userB.client;
    expect((await db.from("works").select("id").eq("id", s.workA)).data).toEqual([]);
    expect((await db.from("expenses").select("id").eq("work_id", s.workA)).data).toEqual([]);
    expect(await listReceipts(db, expenseA)).toEqual({ items: [], failed: false });
    expect(await getWorkAccess(db, s.userB.id, s.workA)).toBeNull();
  });

  it("convite amarrado a um e-mail só é aceito por essa conta", async () => {
    const alvo = await s.addUser();
    const outra = await s.addUser();
    const { data: alvoAuth } = await alvo.client.auth.getUser();
    const email = alvoAuth.user?.email ?? "";
    const invite = await createInvite(s.userA.client, s.workA, "viewer", `  ${email.toUpperCase()} `);
    if (!invite.ok) throw new Error(invite.error);

    const pending = await listPendingInvites(s.userA.client, s.workA);
    expect(pending.ok && pending.data.find((i) => i.token === invite.data.token)?.inviteeEmail).toBe(email);

    const wrong = await acceptInvite(outra.client, invite.data.token);
    expect(wrong).toEqual({
      ok: false,
      error: "Este convite foi enviado para outro e-mail. Entre com a conta desse e-mail ou peça um link novo a quem compartilhou.",
    });
    const stillOpen = await listPendingInvites(s.userA.client, s.workA);
    expect(stillOpen.ok && stillOpen.data.some((i) => i.token === invite.data.token)).toBe(true);

    expect((await acceptInvite(alvo.client, invite.data.token)).ok).toBe(true);
  });

  it("e-mail de convite inválido não cria convite", async () => {
    const result = await createInvite(s.userA.client, s.workA, "viewer", "nao-e-email");
    expect(result).toEqual({ ok: false, error: "Informe um e-mail válido." });
  });
});
