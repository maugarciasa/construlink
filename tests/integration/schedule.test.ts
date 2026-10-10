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

  it("mesmo nome (outra caixa) atualiza sem duplicar", async () => {
    expect((await savePhase(s.userA.client, s.userA.id, phase(" fundação ", "2026-10-01", "2026-10-31", 80))).ok).toBe(true);
    const res = await listPhases(s.userA.client, s.workA);
    expect(res.ok && res.data).toHaveLength(2);
    expect(res.ok && res.data.find((p) => p.name === "Fundação")?.percentDone).toBe(80);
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
