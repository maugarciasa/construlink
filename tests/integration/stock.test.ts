import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createScenario, type Scenario } from "../helpers/scenario";
import { todayISO } from "@/lib/format";
import { acceptInvite, createInvite } from "@/modules/sharing/service";
import { shoppingList } from "@/modules/stock/balance";
import { createItem, deleteItem, listMoves, listStock, registerMove, updateItem } from "@/modules/stock/service";

describe("estoque e lista de compras", () => {
  let s: Scenario;
  let itemId: string;
  beforeAll(async () => { s = await createScenario(); });
  afterAll(async () => { await s?.cleanup(); });

  const move = (kind: "in" | "out", qty: number) =>
    registerMove(s.userA.client, s.userA.id, { workId: s.workA, itemId, kind, qty, movedOn: todayISO(), note: "" });

  it("cimento com mínimo 10: entra 8 e sai 3, saldo 5 e vai para a lista de compras", async () => {
    const item = await createItem(s.userA.client, s.userA.id, { workId: s.workA, name: "Cimento", unit: "saco", minQty: 10 });
    if (!item.ok) throw new Error(item.error);
    itemId = item.data.id;
    expect((await move("in", 8)).ok).toBe(true);
    expect((await move("out", 3)).ok).toBe(true);
    const list = await listStock(s.userA.client, s.workA);
    expect(list).toEqual({ ok: true, data: [{ id: itemId, name: "Cimento", unit: "saco", minQty: 10, balance: 5 }] });
    expect(list.ok && shoppingList(list.data)).toEqual([{ name: "Cimento", unit: "saco", toBuy: 5 }]);
  });

  it("entrada de 6 tira o item da lista", async () => {
    expect((await move("in", 6)).ok).toBe(true);
    const list = await listStock(s.userA.client, s.workA);
    expect(list.ok && list.data[0].balance).toBe(11);
    expect(list.ok && shoppingList(list.data)).toEqual([]);
  });

  it("nome repetido e quantidade zero são recusados", async () => {
    expect(await createItem(s.userA.client, s.userA.id, { workId: s.workA, name: "Cimento", unit: "saco", minQty: 0 }))
      .toEqual({ ok: false, error: "Já existe um item com este nome no estoque." });
    expect((await move("out", 0)).ok).toBe(false);
  });

  it("acompanhante lê e não movimenta; lançador e estranho não leem", async () => {
    const viewer = await s.addUser();
    const launcher = await s.addUser();
    for (const [user, role] of [[viewer, "viewer"], [launcher, "launcher"]] as const) {
      const invite = await createInvite(s.userA.client, s.workA, role);
      if (!invite.ok) throw new Error(invite.error);
      expect((await acceptInvite(user.client, invite.data.token)).ok).toBe(true);
    }
    const seen = await listStock(viewer.client, s.workA);
    expect(seen.ok && seen.data.map((i) => [i.name, i.balance])).toEqual([["Cimento", 11]]);
    expect((await registerMove(viewer.client, s.userA.id, { workId: s.workA, itemId, kind: "out", qty: 1, movedOn: todayISO() })).ok).toBe(false);
    expect((await deleteItem(viewer.client, s.workA, itemId)).ok).toBe(false);

    expect(await listStock(launcher.client, s.workA)).toEqual({ ok: true, data: [] });
    expect(await listStock(s.userB.client, s.workA)).toEqual({ ok: true, data: [] });
  });

  it("dono edita o item; nome de outro item é recusado", async () => {
    const other = await createItem(s.userA.client, s.userA.id, { workId: s.workA, name: "Areia", unit: "m³", minQty: 0 });
    if (!other.ok) throw new Error(other.error);
    expect((await updateItem(s.userA.client, s.workA, itemId, { workId: s.workA, name: "Cimento CP-II", unit: "sacos", minQty: 12 })).ok).toBe(true);
    const list = await listStock(s.userA.client, s.workA);
    expect(list.ok && list.data.find((i) => i.id === itemId)).toMatchObject({ name: "Cimento CP-II", unit: "sacos", minQty: 12, balance: 11 });
    expect(await updateItem(s.userA.client, s.workA, itemId, { workId: s.workA, name: "Areia", unit: "saco", minQty: 0 }))
      .toEqual({ ok: false, error: "Já existe um item com este nome no estoque." });
    expect((await deleteItem(s.userA.client, s.workA, other.data.id)).ok).toBe(true);
  });

  it("movimento ligado a uma despesa aparece no histórico, do mais novo para o mais antigo", async () => {
    const expense = await s.userA.client.from("expenses")
      .insert({ owner_id: s.userA.id, work_id: s.workA, category_id: s.categoryA, amount_cents: 35000, description: "Cimento na loja" })
      .select("id").single();
    if (expense.error) throw expense.error;
    expect((await registerMove(s.userA.client, s.userA.id, { workId: s.workA, itemId, kind: "in", qty: 10, movedOn: todayISO(), expenseId: expense.data.id })).ok).toBe(true);
    const moves = await listMoves(s.userA.client, s.workA);
    if (!moves.ok) throw new Error(moves.error);
    expect(moves.data).toHaveLength(4);
    expect(moves.data[0]).toMatchObject({ itemId, kind: "in", qty: 10, expenseId: expense.data.id });
  });

  it("dono exclui o item com os movimentos", async () => {
    expect((await deleteItem(s.userA.client, s.workA, itemId)).ok).toBe(true);
    expect(await listStock(s.userA.client, s.workA)).toEqual({ ok: true, data: [] });
  });
});
