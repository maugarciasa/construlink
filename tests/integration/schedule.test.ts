import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createScenario, type Scenario } from "../helpers/scenario";
import { acceptInvite, createInvite } from "@/modules/sharing/service";
import { deletePhase, listPhases, savePhase } from "@/modules/schedule/service";

describe("cronograma por fases", () => {
  let s: Scenario;
  beforeAll(async () => { s = await createScenario(); });
  afterAll(async () => { await s?.cleanup(); });

  const phase = (name: string, plannedStart: string, plannedEnd: string, percentDone = 0) => ({ workId: s.workA, name, plannedStart, plannedEnd, percentDone });

  it("dono cria 2 fases e lista na ordem de planned_start", async () => {
    expect((await savePhase(s.userA.client, s.userA.id, phase("Alvenaria", "2026-11-01", "2026-11-30"))).ok).toBe(true);
    expect((await savePhase(s.userA.client, s.userA.id, phase("Fundação", "2026-10-01", "2026-10-31", 50))).ok).toBe(true);
    const res = await listPhases(s.userA.client, s.workA);
    expect(res.ok && res.data.map((p) => p.name)).toEqual(["Fundação", "Alvenaria"]);
  });

  it("criar com nome repetido (outra caixa) é recusado e não mexe na fase que existe", async () => {
    const res = await savePhase(s.userA.client, s.userA.id, phase(" fundação ", "2026-10-05", "2026-10-31"));
    expect(res).toEqual({ ok: false, error: "Já existe a fase Fundação. Para mudar as datas ou o andamento, toque em Editar nela." });
    const list = await listPhases(s.userA.client, s.workA);
    expect(list.ok && list.data).toHaveLength(2);
    expect(list.ok && list.data.find((p) => p.name === "Fundação")).toMatchObject({ plannedStart: "2026-10-01", percentDone: 50 });
  });

  it("dono edita nome, datas e andamento pelo id, sem duplicar", async () => {
    const before = await listPhases(s.userA.client, s.workA);
    if (!before.ok) throw new Error("setup");
    const [foundation, walls] = before.data;
    const edit = (id: string, input: object) => savePhase(s.userA.client, s.userA.id, { ...input, id });
    // manter o próprio nome não é repetição
    expect((await edit(foundation.id, phase("Fundação", "2026-10-01", "2026-10-31", 80))).ok).toBe(true);
    expect((await edit(foundation.id, phase("fundação e baldrame", "2026-10-02", "2026-11-05", 90))).ok).toBe(true);
    expect((await edit(foundation.id, phase("ALVENARIA", "2026-10-02", "2026-11-05", 90))).ok).toBe(false);
    const after = await listPhases(s.userA.client, s.workA);
    expect(after.ok && after.data).toEqual([
      { ...foundation, name: "fundação e baldrame", plannedStart: "2026-10-02", plannedEnd: "2026-11-05", percentDone: 90 },
      walls,
    ]);
    // id de outra obra, de outra pessoa ou inválido não grava nada
    expect((await edit(walls.id, { ...phase("Trocada", "2026-10-01", "2026-10-02"), workId: s.workB })).ok).toBe(false);
    expect((await savePhase(s.userB.client, s.userB.id, { ...phase("Trocada", "2026-10-01", "2026-10-02"), id: walls.id })).ok).toBe(false);
    expect((await edit("x", phase("Trocada", "2026-10-01", "2026-10-02"))).ok).toBe(false);
    expect(await listPhases(s.userA.client, s.workA)).toEqual(after);
  });

  it("fim antes do início e percentual inválido voltam ok:false", async () => {
    expect((await savePhase(s.userA.client, s.userA.id, phase("Telhado", "2026-12-10", "2026-12-01"))).ok).toBe(false);
    expect((await savePhase(s.userA.client, s.userA.id, phase("Telhado", "2026-12-01", "2026-12-10", 101))).ok).toBe(false);
  });

  it("acompanhante lê e não grava; lançador lê zero; estranho não grava nem apaga", async () => {
    const viewer = await s.addUser();
    const launcher = await s.addUser();
    for (const [user, role] of [[viewer, "viewer"], [launcher, "launcher"]] as const) {
      const invite = await createInvite(s.userA.client, s.workA, role);
      if (!invite.ok) throw new Error(invite.error);
      expect((await acceptInvite(user.client, invite.data.token)).ok).toBe(true);
    }
    const seen = await listPhases(viewer.client, s.workA);
    expect(seen.ok && seen.data).toHaveLength(2);
    expect((await savePhase(viewer.client, s.userA.id, phase("Intruso", "2026-10-01", "2026-10-02"))).ok).toBe(false);
    const none = await listPhases(launcher.client, s.workA);
    expect(none.ok && none.data).toEqual([]);
    expect((await savePhase(launcher.client, s.userA.id, phase("Intruso", "2026-10-01", "2026-10-02"))).ok).toBe(false);

    const stranger = await listPhases(s.userB.client, s.workA);
    expect(stranger.ok && stranger.data).toEqual([]);
    const mine = await listPhases(s.userA.client, s.workA);
    const id = mine.ok ? mine.data[0].id : "";
    expect((await deletePhase(viewer.client, s.workA, id)).ok).toBe(false);
    expect((await deletePhase(s.userB.client, s.workA, id)).ok).toBe(false);
    expect((await deletePhase(s.userA.client, s.workB, id)).ok).toBe(false); // obra errada
    const still = await listPhases(s.userA.client, s.workA);
    expect(still.ok && still.data).toHaveLength(2);
  });

  it("dono apaga a fase", async () => {
    const mine = await listPhases(s.userA.client, s.workA);
    if (!mine.ok) throw new Error("setup");
    for (const p of mine.data) expect((await deletePhase(s.userA.client, s.workA, p.id)).ok).toBe(true);
    const after = await listPhases(s.userA.client, s.workA);
    expect(after.ok && after.data).toEqual([]);
  });
});
