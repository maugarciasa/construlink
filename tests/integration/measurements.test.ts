import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createScenario, type Scenario } from "../helpers/scenario";
import { todayISO } from "@/lib/format";
import { acceptInvite, createInvite } from "@/modules/sharing/service";
import { saveAgreement } from "@/modules/professionals/service";
import { createMeasurement, deleteMeasurement, listMeasurements, releaseMeasurement } from "@/modules/measurements/service";

describe("medição por profissional", () => {
  let s: Scenario;
  let agreementId: string;
  let laborCategory: string;
  let first: string;
  let last: string;
  beforeAll(async () => {
    s = await createScenario();
    const category = await s.userA.client
      .from("categories")
      .insert({ owner_id: s.userA.id, work_id: s.workA, name: "Mão de obra", kind: "labor", position: 1 })
      .select("id")
      .single();
    if (category.error) throw category.error;
    laborCategory = category.data.id;
    const agreement = await saveAgreement(s.userA.client, s.userA.id, { workId: s.workA, name: "Zé Pedreiro", kind: "empreitada", agreedCents: 900_000 });
    if (!agreement.ok) throw new Error(agreement.error);
    agreementId = agreement.data.id;
  });
  afterAll(async () => { await s?.cleanup(); });

  const measure = (percentCumulative: number) =>
    createMeasurement(s.userA.client, s.userA.id, { workId: s.workA, agreementId, measuredOn: todayISO(), percentCumulative, note: "" });

  it("(a) combinado de R$ 9.000,00 medido em 30% e 100% vale 2.700,00 e 6.300,00", async () => {
    const a = await measure(30);
    expect(a.ok && a.data.amountCents).toBe(270_000);
    if (a.ok) first = a.data.id;
    const b = await measure(100);
    expect(b.ok && b.data.amountCents).toBe(630_000);
    if (b.ok) last = b.data.id;
  });

  it("(b) mesmo percentual ou menor que o anterior é recusado, também por chamada direta", async () => {
    const same = await measure(30);
    expect(same).toEqual({ ok: false, error: "Informe um percentual maior que o da medição anterior (100%)." });
    expect((await measure(20)).ok).toBe(false);
    const direct = await s.userA.client
      .from("work_measurements")
      .insert({ owner_id: s.userA.id, work_id: s.workA, agreement_id: agreementId, percent_cumulative: 50, amount_cents: 1 });
    expect(direct.error?.code).toBe("P0001");
    const future = await createMeasurement(s.userA.client, s.userA.id, { workId: s.workA, agreementId, measuredOn: "2999-01-01", percentCumulative: 100 });
    expect(future.ok).toBe(false);
  });

  it("(c) liberar duas vezes em paralelo cria uma só despesa a pagar", async () => {
    const input = { workId: s.workA, measurementId: first, categoryId: laborCategory, dueOn: "2026-11-10" };
    const [x, y] = await Promise.all([
      releaseMeasurement(s.userA.client, s.userA.id, input),
      releaseMeasurement(s.userA.client, s.userA.id, input),
    ]);
    expect(x.ok && y.ok).toBe(true);
    const expenseId = x.ok ? x.data.expenseId : "";
    expect(y.ok && y.data.expenseId).toBe(expenseId);
    const expenses = await s.userA.client.from("expenses").select("id, paid, counterparty, amount_cents, due_on").eq("work_id", s.workA).eq("description", "Medição 30% · Zé Pedreiro");
    expect(expenses.data).toEqual([{ id: expenseId, paid: false, counterparty: "Zé Pedreiro", amount_cents: 270_000, due_on: "2026-11-10" }]);
    const row = await s.userA.client.from("work_measurements").select("expense_id, released_at").eq("id", first).single();
    expect(row.data?.expense_id).toBe(expenseId);
    expect(row.data?.released_at).not.toBeNull();
    // um terceiro clique, depois, também devolve a mesma despesa
    const again = await releaseMeasurement(s.userA.client, s.userA.id, input);
    expect(again.ok && again.data.expenseId).toBe(expenseId);
    const list = await listMeasurements(s.userA.client, s.workA);
    expect(list.ok && list.data[0].releasedPct).toBe(30);
  });

  it("(d) categoria que não é de mão de obra é recusada", async () => {
    const res = await releaseMeasurement(s.userA.client, s.userA.id, { workId: s.workA, measurementId: last, categoryId: s.categoryA, dueOn: "2026-11-10" });
    expect(res).toEqual({ ok: false, error: "Escolha uma categoria de mão de obra." });
    const row = await s.userA.client.from("work_measurements").select("released_at").eq("id", last).single();
    expect(row.data?.released_at).toBeNull();
  });

  it("(e) acompanhante lê as medições e não libera; lançador não lê nada", async () => {
    const viewer = await s.addUser();
    const launcher = await s.addUser();
    for (const [user, role] of [[viewer, "viewer"], [launcher, "launcher"]] as const) {
      const invite = await createInvite(s.userA.client, s.workA, role);
      if (!invite.ok) throw new Error(invite.error);
      expect((await acceptInvite(user.client, invite.data.token)).ok).toBe(true);
    }
    const seen = await listMeasurements(viewer.client, s.workA);
    expect(seen.ok && seen.data.map((g) => [g.name, g.rows.map((r) => r.amountCents)])).toEqual([["Zé Pedreiro", [270_000, 630_000]]]);
    const released = await releaseMeasurement(viewer.client, s.userA.id, { workId: s.workA, measurementId: last, categoryId: laborCategory, dueOn: "2026-11-10" });
    expect(released.ok).toBe(false);
    expect((await deleteMeasurement(viewer.client, s.workA, last)).ok).toBe(false);

    const none = await listMeasurements(launcher.client, s.workA);
    expect(none.ok && none.data).toEqual([]);
    const direct = await launcher.client.from("work_measurements").select("id").eq("work_id", s.workA);
    expect(direct.data).toEqual([]);
    const stranger = await listMeasurements(s.userB.client, s.workA);
    expect(stranger.ok && stranger.data).toEqual([]);
  });

  it("dono só exclui a última medição ainda não liberada", async () => {
    expect(await deleteMeasurement(s.userA.client, s.workA, first)).toEqual({ ok: false, error: "Medição liberada não pode ser excluída." });
    expect((await deleteMeasurement(s.userA.client, s.workA, last)).ok).toBe(true);
    const list = await listMeasurements(s.userA.client, s.workA);
    expect(list.ok && list.data[0].rows.map((r) => r.percentCumulative)).toEqual([30]);
  });
});
