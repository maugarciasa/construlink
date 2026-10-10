import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createScenario, type Scenario } from "../helpers/scenario";
import { acceptInvite, createInvite } from "@/modules/sharing/service";
import { MAX_RECEIPT_BYTES } from "@/modules/expenses/receipt-limits";
import { attachWorkFile, deleteWorkFile, signedWorkFileUrls, WORK_FILES_BUCKET } from "@/modules/documents/work-files";

const PNG = Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==", "base64"));

describe("arquivos da obra", () => {
  let s: Scenario;
  let fileId: string;
  let path: string;
  beforeAll(async () => { s = await createScenario(); });
  afterAll(async () => { await s?.cleanup(); });

  const listObjects = async () => (await s.userA.client.storage.from(WORK_FILES_BUCKET).list(`${s.userA.id}/${s.workA}`)).data ?? [];

  it("dono sobe um documento; a linha existe e a URL assinada responde 200", async () => {
    const res = await attachWorkFile(s.userA.client, s.userA.id, s.workA, { kind: "document", docType: "alvara", title: "Alvará", expiresOn: "2027-01-31" }, { bytes: PNG, mimeType: "image/png" });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    fileId = res.data.id;
    const rows = await s.userA.client.from("work_files").select("storage_path, title, doc_type, size_bytes").eq("id", fileId);
    expect(rows.data).toHaveLength(1);
    path = rows.data![0].storage_path;
    expect(path).toMatch(new RegExp(`^${s.userA.id}/${s.workA}/[0-9a-f-]{36}\\.png$`));
    expect(rows.data![0]).toMatchObject({ title: "Alvará", doc_type: "alvara", size_bytes: PNG.byteLength });
    const urls = await signedWorkFileUrls(s.userA.client, [path]);
    expect((await fetch(urls[path])).status).toBe(200);
  });

  it("acompanhante lista e obtém URL; estranho não vê a linha", async () => {
    const invite = await createInvite(s.userA.client, s.workA, "viewer");
    if (!invite.ok) throw new Error(invite.error);
    expect((await acceptInvite(s.userB.client, invite.data.token)).ok).toBe(true);
    const seen = await s.userB.client.from("work_files").select("storage_path").eq("work_id", s.workA);
    expect(seen.data?.map((r) => r.storage_path)).toEqual([path]);
    const urls = await signedWorkFileUrls(s.userB.client, [path]);
    expect((await fetch(urls[path])).status).toBe(200);
    const stranger = await s.addUser();
    expect((await stranger.client.from("work_files").select("id").eq("work_id", s.workA)).data).toEqual([]);
    expect(await signedWorkFileUrls(stranger.client, [path])).toEqual({});
  });

  it("recusa arquivo grande demais, tipo proibido e ids inválidos sem criar objeto", async () => {
    const before = (await listObjects()).length;
    const meta = { kind: "document" as const, title: "X" };
    expect((await attachWorkFile(s.userA.client, s.userA.id, s.workA, meta, { bytes: new Uint8Array(MAX_RECEIPT_BYTES + 1), mimeType: "image/png" })).ok).toBe(false);
    expect((await attachWorkFile(s.userA.client, s.userA.id, s.workA, meta, { bytes: PNG, mimeType: "application/x-msdownload" })).ok).toBe(false);
    expect((await attachWorkFile(s.userA.client, s.userA.id, s.workA, { ...meta, title: "  " }, { bytes: PNG, mimeType: "image/png" })).ok).toBe(false);
    expect((await attachWorkFile(s.userA.client, s.userA.id, "nao-uuid", meta, { bytes: PNG, mimeType: "image/png" })).ok).toBe(false);
    // conteúdo que não confere com o tipo declarado (exe/html renomeado)
    const html = new TextEncoder().encode("<html><script>alert(1)</script></html>");
    expect((await attachWorkFile(s.userA.client, s.userA.id, s.workA, meta, { bytes: html, mimeType: "application/pdf" })).ok).toBe(false);
    expect((await attachWorkFile(s.userA.client, s.userA.id, s.workA, meta, { bytes: html, mimeType: "image/png" })).ok).toBe(false);
    expect(await listObjects()).toHaveLength(before);
    expect((await s.userA.client.from("work_files").select("id").eq("title", "X")).data).toEqual([]);
  });

  it("estranho não anexa na obra alheia", async () => {
    const before = (await listObjects()).length;
    const res = await attachWorkFile(s.userB.client, s.userB.id, s.workA, { kind: "document", title: "Intruso" }, { bytes: PNG, mimeType: "image/png" });
    // B é acompanhante aqui: só leitura, sem inserir documento
    expect(res.ok).toBe(false);
    expect(await listObjects()).toHaveLength(before);
  });

  it("deleteWorkFile remove linha e objeto (acompanhante não consegue)", async () => {
    expect((await deleteWorkFile(s.userB.client, fileId)).ok).toBe(false);
    expect((await deleteWorkFile(s.userA.client, fileId)).ok).toBe(true);
    expect((await s.userA.client.from("work_files").select("id").eq("id", fileId)).data).toEqual([]);
    expect((await listObjects()).map((o) => o.name)).not.toContain(path.split("/").pop());
  });
});
