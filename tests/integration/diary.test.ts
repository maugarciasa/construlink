import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createScenario, type Scenario } from "../helpers/scenario";
import { acceptInvite, createInvite } from "@/modules/sharing/service";
import { attachWorkFile, signedWorkFileUrls, workFileObjects, WORK_FILES_BUCKET } from "@/modules/documents/work-files";
import { contentId } from "@/modules/shared/content-id";
import { deleteDiaryEntry, listDiary, saveDiaryEntry, updateDiaryEntry } from "@/modules/diary/service";

const PNG = new Uint8Array(await sharp({ create: { width: 8, height: 8, channels: 3, background: "#888" } }).png().toBuffer());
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
      // quem lê a foto lê a miniatura; estranho não lê nenhuma das duas
      const [, thumb] = workFileObjects(launcherPhoto);
      for (const reader of [launcher, viewer, s.userA]) {
        const signed = await signedWorkFileUrls(reader.client, [thumb]);
        expect((await fetch(signed[thumb])).headers.get("content-type")).toBe("image/webp");
      }
      expect(await signedWorkFileUrls(s.userB.client, workFileObjects(launcherPhoto))).toEqual({});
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
    expect((await deleteDiaryEntry(launcher.client, s.workA, launcherEntry)).ok).toBe(false);
    expect((await listDiary(launcher.client, s.workA)).ok).toBe(true);
  });

  it("dono corrige qualquer registro e as fotos ficam; lançador e estranho não corrigem", async () => {
    const fixed = { ...entry(s.workA, "Texto corrigido"), weather: null, workers: null };
    const [launcher] = [await s.addUser()];
    const invite = await createInvite(s.userA.client, s.workA, "launcher");
    if (!invite.ok) throw new Error(invite.error);
    expect((await acceptInvite(launcher.client, invite.data.token)).ok).toBe(true);
    const own = await saveDiaryEntry(launcher.client, s.userA.id, entry(s.workA, "Original do lançador"));
    if (!own.ok) throw new Error(own.error);
    expect((await updateDiaryEntry(launcher.client, own.data.id, fixed)).ok).toBe(false);
    expect((await updateDiaryEntry(s.userB.client, launcherEntry, fixed)).ok).toBe(false);
    expect((await updateDiaryEntry(s.userA.client, launcherEntry, { ...fixed, note: " " })).ok).toBe(false);
    // o registro só muda pela obra a que pertence
    expect((await updateDiaryEntry(s.userA.client, launcherEntry, { ...fixed, workId: "00000000-0000-4000-8000-000000000000" })).ok).toBe(false);
    expect((await updateDiaryEntry(s.userA.client, launcherEntry, fixed)).ok).toBe(true);
    const list = await listDiary(s.userA.client, s.workA);
    if (!list.ok) throw new Error(list.error);
    expect(list.data.find((e) => e.id === launcherEntry)).toMatchObject({ note: "Texto corrigido", weather: null, workers: null, photos: [{ path: launcherPhoto }] });
    expect(list.data.find((e) => e.id === own.data.id)?.note).toBe("Original do lançador");
    expect((await deleteDiaryEntry(s.userA.client, s.workA, own.data.id)).ok).toBe(true);
  });

  it("reenviar a mesma foto devolve a que já entrou, sem segunda linha nem segundo arquivo", async () => {
    const entry = await saveDiaryEntry(s.userA.client, s.userA.id, { workId: s.workA, entryOn: "2026-10-03", weather: null, workers: null, note: "Reenvio", progressPct: null });
    if (!entry.ok) throw new Error(entry.error);
    const files = async () => (await s.userA.client.storage.from(WORK_FILES_BUCKET).list(`${s.userA.id}/${s.workA}`)).data?.length ?? 0;
    const before = await files();
    const send = () => attachWorkFile(s.userA.client, s.userA.id, s.workA, { kind: "diary", refId: entry.data.id, title: "Foto do diário" }, { bytes: PNG, mimeType: "image/png" }, contentId([entry.data.id], PNG));
    const first = await send();
    expect(first.ok).toBe(true);
    expect(await send()).toEqual(first);
    expect((await s.userA.client.from("work_files").select("id").eq("ref_id", entry.data.id)).data).toHaveLength(1);
    expect(await files()).toBe(before + 2); // foto e miniatura
    expect((await deleteDiaryEntry(s.userA.client, s.workA, entry.data.id)).ok).toBe(true);
  });

  it("dono apaga a entrada e a foto some do Storage", async () => {
    const before = await s.userA.client.storage.from(WORK_FILES_BUCKET).list(`${s.userA.id}/${s.workA}`);
    expect(before.data?.map((o) => o.name)).toContain(launcherPhoto.split("/").pop());
    expect((await deleteDiaryEntry(s.userA.client, s.workA, launcherEntry)).ok).toBe(true);
    const after = await s.userA.client.storage.from(WORK_FILES_BUCKET).list(`${s.userA.id}/${s.workA}`);
    expect(after.data?.map((o) => o.name) ?? []).not.toContain(launcherPhoto.split("/").pop());
    expect(after.data?.filter((o) => o.name.endsWith(".thumb.webp")) ?? []).toEqual([]);
    expect((await s.userA.client.from("work_files").select("id").eq("ref_id", launcherEntry)).data).toEqual([]);
  });

  it("lançador não lê foto do dono nem documento, nem a foto de outro lançador", async () => {
    const l1 = await s.addUser();
    const l2 = await s.addUser();
    for (const user of [l1, l2]) {
      const invite = await createInvite(s.userA.client, s.workA, "launcher");
      if (!invite.ok) throw new Error(invite.error);
      expect((await acceptInvite(user.client, invite.data.token)).ok).toBe(true);
    }
    const mk = async (client: Scenario["userA"]["client"], note: string) => {
      const saved = await saveDiaryEntry(client, s.userA.id, entry(s.workA, note));
      if (!saved.ok) throw new Error(saved.error);
      return saved.data.id;
    };
    const ownerDiary = await mk(s.userA.client, "Entrada do dono com foto");
    const l1Diary = await mk(l1.client, "Entrada do lançador 1");
    const photoOf = async (client: Scenario["userA"]["client"], refId: string, kind: "diary" | "document") => {
      const res = await attachWorkFile(client, s.userA.id, s.workA, { kind, refId: kind === "diary" ? refId : undefined, docType: kind === "document" ? "alvara" as const : undefined, title: kind === "diary" ? "Foto do diário" : "Alvará" }, { bytes: PNG, mimeType: "image/png" });
      if (!res.ok) throw new Error(res.error);
      const row = await client.from("work_files").select("storage_path").eq("id", res.data.id).single();
      if (row.error) throw row.error;
      return row.data.storage_path;
    };
    const ownerPhoto = await photoOf(s.userA.client, ownerDiary, "diary");
    const docPath = await photoOf(s.userA.client, ownerDiary, "document");
    const l1Photo = await photoOf(l1.client, l1Diary, "diary");

    // o dono também grava um documento: o lançador não pode inserir documento
    const forged = await attachWorkFile(l1.client, s.userA.id, s.workA, { kind: "document", docType: "alvara", title: "Falso" }, { bytes: PNG, mimeType: "image/png" });
    expect(forged.ok).toBe(false);

    // lançador 1: só a própria foto (controle positivo); nada de dono nem documento
    const own = await l1.client.from("work_files").select("storage_path").eq("work_id", s.workA);
    expect(own.data?.map((r) => r.storage_path)).toEqual([l1Photo]);
    expect(Object.keys(await signedWorkFileUrls(l1.client, [ownerPhoto, docPath]))).toEqual([]);
    const ownUrls = await signedWorkFileUrls(l1.client, [l1Photo]);
    expect((await fetch(ownUrls[l1Photo])).status).toBe(200);

    // lançador 2: não vê nada da obra além do que ele mesmo gravou (nada)
    expect((await l2.client.from("work_files").select("id").eq("work_id", s.workA)).data).toEqual([]);
    expect(await signedWorkFileUrls(l2.client, [l1Photo, ownerPhoto, docPath])).toEqual({});

    // controle positivo: o dono lê as três
    const ownerUrls = await signedWorkFileUrls(s.userA.client, [ownerPhoto, docPath, l1Photo]);
    expect(Object.keys(ownerUrls).sort()).toEqual([ownerPhoto, docPath, l1Photo].sort());
  });
});
