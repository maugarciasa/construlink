import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createScenario, type Scenario } from "../helpers/scenario";
import { deleteAgreement, listProfessionals, saveAgreement } from "@/modules/professionals/service";

describe("professionals service", () => {
  let s: Scenario;
  let laborA: string;
  beforeAll(async () => {
    s = await createScenario();
    const cat = await s.userA.client
      .from("categories")
      .insert({ owner_id: s.userA.id, work_id: s.workA, name: "Mão de obra", kind: "labor", position: 1 })
      .select("id")
      .single();
    if (cat.error) throw cat.error;
    laborA = cat.data.id;
    const rows = [
      { category_id: laborA, amount_cents: 10000, counterparty: "Zé Pedreiro", paid: true },
      { category_id: laborA, amount_cents: 5000, counterparty: " zé pedreiro", paid: false, due_on: "2026-11-01" },
      { category_id: s.categoryA, amount_cents: 99900, counterparty: "Zé Pedreiro", paid: true },
    ];
    const ins = await s.userA.client
      .from("expenses")
      .insert(rows.map((r) => ({ ...r, owner_id: s.userA.id, work_id: s.workA, description: "x", occurred_on: "2026-10-07" })));
    if (ins.error) throw ins.error;
  });
  afterAll(async () => { await s?.cleanup(); });

  it("lista só mão de obra, agrupada, sem combinado", async () => {
    const res = await listProfessionals(s.userA.client, s.workA);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data).toHaveLength(1);
    expect(res.data[0]).toMatchObject({ name: "Zé Pedreiro", paidCents: 10000, dueCents: 5000, totalCents: 15000, agreement: null });
  });

  it("saveAgreement cria, atualiza sem duplicar (nome com outra caixa) e reflete no saldo", async () => {
    const base = { workId: s.workA, name: "Zé Pedreiro", kind: "empreitada", agreedCents: 50000 };
    expect((await saveAgreement(s.userA.client, s.userA.id, base)).ok).toBe(true);
    expect((await saveAgreement(s.userA.client, s.userA.id, { ...base, name: " zé  pedreiro", kind: "diaria", agreedCents: 60000 })).ok).toBe(true);
    const rows = await s.userA.client.from("professional_agreements").select("name,kind,agreed_cents").eq("work_id", s.workA);
    expect(rows.data).toEqual([{ name: "Zé Pedreiro", kind: "diaria", agreed_cents: 60000 }]);
    const res = await listProfessionals(s.userA.client, s.workA);
    if (!res.ok) throw new Error("setup");
    expect(res.data[0].balanceCents).toBe(45000);
  });

  it("combinado sem despesas aparece na lista", async () => {
    await saveAgreement(s.userA.client, s.userA.id, { workId: s.workA, name: "Bia Eletricista", kind: "diaria", agreedCents: 8000 });
    const res = await listProfessionals(s.userA.client, s.workA);
    if (!res.ok) throw new Error("setup");
    expect(res.data.find((r) => r.name === "Bia Eletricista")?.balanceCents).toBe(8000);
  });

  it("rejeita entrada inválida", async () => {
    const ok = { workId: s.workA, name: "Ana", kind: "diaria", agreedCents: 100 };
    for (const bad of [{ ...ok, name: "  " }, { ...ok, kind: "mensal" }, { ...ok, agreedCents: 0 }, { ...ok, agreedCents: Number.NaN }, { ...ok, workId: "x" }]) {
      expect((await saveAgreement(s.userA.client, s.userA.id, bad)).ok).toBe(false);
    }
  });

  it("isolamento: B não vê, não grava e não apaga dados de A", async () => {
    const listed = await listProfessionals(s.userB.client, s.workA);
    expect(listed.ok && listed.data).toEqual([]);
    expect((await saveAgreement(s.userB.client, s.userB.id, { workId: s.workA, name: "Intruso", kind: "diaria", agreedCents: 1 })).ok).toBe(false);
    const mine = await s.userA.client.from("professional_agreements").select("id").eq("work_id", s.workA);
    const id = mine.data?.[0]?.id as string;
    expect((await deleteAgreement(s.userB.client, id)).ok).toBe(false);
    expect((await s.userA.client.from("professional_agreements").select("id").eq("id", id)).data).toHaveLength(1);
  });

  it("deleteAgreement apaga o combinado do dono", async () => {
    const mine = await s.userA.client.from("professional_agreements").select("id").eq("work_id", s.workA);
    for (const row of mine.data ?? []) expect((await deleteAgreement(s.userA.client, row.id)).ok).toBe(true);
    expect((await s.userA.client.from("professional_agreements").select("id").eq("work_id", s.workA)).data).toEqual([]);
  });
});
