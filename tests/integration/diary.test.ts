import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createScenario, type Scenario } from "../helpers/scenario";
import { acceptInvite, createInvite } from "@/modules/sharing/service";
import { attachWorkFile, signedWorkFileUrls, WORK_FILES_BUCKET } from "@/modules/documents/work-files";
import { deleteDiaryEntry, listDiary, saveDiaryEntry } from "@/modules/diary/service";

const PNG = Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==", "base64"));
const entry = (workId: string, note: string) => ({ workId, entryOn: "2026-10-01", weather: "sol", workers: 3, note, progressPct: 10 });

describe("diário de obra", () => {
  let s: Scenario;
  let ownerEntry: string;
  let launcherEntry: string;
  let launcherPhoto: string;
  beforeAll(async () => { s = await createScenario(); });
  afterAll(async () => { await s?.cleanup(); });

  it("dono salva entrada com o próprio id como owner_id", async () => {
    const res = await saveDiaryEntry(s.userA.client, s.userA.id, entry(s.workA, "Concretagem da laje"));
    expect(res.ok).toBe(true);
    if (res.ok) ownerEntry = res.data.id;
    const bad = await saveDiaryEntry(s.userA.client, s.userA.id, { ...entry(s.workA, "x"), progressPct: 101 });
    expect(bad.ok).toBe(false);
  });

  it("lançador salva a dele e só enxerga a dele; acompanhante vê as duas; estranho vê vazio", async () => {
    const launcher = await s.addUser();
    const viewer = await s.addUser();
    for (const [user, role] of [[launcher, "launcher"], [viewer, "viewer"]] as const) {
      const invite = await createInvite(s.userA.client, s.workA, role);
      if (!invite.ok) throw new Error(invite.error);
      expect((await acceptInvite(user.client, invite.data.token)).ok).toBe(true);
    }
    const saved = await saveDiaryEntry(launcher.client, s.userA.id, entry(s.workA, "Mestre: alvenaria"));
    expect(saved.ok).toBe(true);
    if (!saved.ok) return;
    launcherEntry = saved.data.id;
    const mine = await listDiary(launcher.client, s.workA);
    expect(mine.ok && mine.data.map((e) => e.id)).toEqual([launcherEntry]);
    expect(mine.ok && mine.data[0].createdBy).toBe(launcher.id);

    // foto do lançador, pela sessão dele (owner_id do objeto = JWT dele)
    const photo = await attachWorkFile(launcher.client, s.userA.id, s.workA, { kind: "diary", refId: launcherEntry, title: "Foto do diário" }, { bytes: PNG, mimeType: "image/png" });
    expect(photo.ok).toBe(true);
    const own = await listDiary(launcher.client, s.workA);
    expect(own.ok && own.data[0].photos).toHaveLength(1);
    if (own.ok) {
      launcherPhoto = own.data[0].photos[0].path;
      const urls = await signedWorkFileUrls(launcher.client, [launcherPhoto]);
      expect((await fetch(urls[launcherPhoto])).status).toBe(200);
    }
    // lançador não anexa foto à entrada do dono
    const foreign = await attachWorkFile(launcher.client, s.userA.id, s.workA, { kind: "diary", refId: ownerEntry, title: "Intruso" }, { bytes: PNG, mimeType: "image/png" });
    expect(foreign.ok).toBe(false);

    const seen = await listDiary(viewer.client, s.workA);
    expect(seen.ok && seen.data.map((e) => e.id).sort()).toEqual([ownerEntry, launcherEntry].sort());
    const stranger = await listDiary(s.userB.client, s.workA);
    expect(stranger.ok && stranger.data).toEqual([]);
    // acompanhante e lançador não gravam como acompanhante / não apagam
    expect((await saveDiaryEntry(viewer.client, s.userA.id, entry(s.workA, "x"))).ok).toBe(false);
    expect((await deleteDiaryEntry(launcher.client, launcherEntry)).ok).toBe(false);
    expect((await listDiary(launcher.client, s.workA)).ok).toBe(true);
  });

  it("dono apaga a entrada e a foto some do Storage", async () => {
    const before = await s.userA.client.storage.from(WORK_FILES_BUCKET).list(`${s.userA.id}/${s.workA}`);
    expect(before.data?.map((o) => o.name)).toContain(launcherPhoto.split("/").pop());
    expect((await deleteDiaryEntry(s.userA.client, launcherEntry)).ok).toBe(true);
    const after = await s.userA.client.storage.from(WORK_FILES_BUCKET).list(`${s.userA.id}/${s.workA}`);
    expect(after.data?.map((o) => o.name) ?? []).not.toContain(launcherPhoto.split("/").pop());
    expect((await s.userA.client.from("work_files").select("id").eq("ref_id", launcherEntry)).data).toEqual([]);
  });
});
