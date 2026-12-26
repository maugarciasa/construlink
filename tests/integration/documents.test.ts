import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createScenario, type Scenario } from "../helpers/scenario";
import { acceptInvite, createInvite } from "@/modules/sharing/service";
import { documentUrl, listDocuments, updateDocument, uploadDocument } from "@/modules/documents/service";
import { signedWorkFileUrls, WORK_FILES_BUCKET } from "@/modules/documents/work-files";

const PDF = new TextEncoder().encode("%PDF-1.4\n%%EOF");
// cabeçalho MZ de um executável do Windows
const EXE = Uint8Array.from([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00]);

describe("documentos da obra", () => {
  let s: Scenario;
  let path: string;
  beforeAll(async () => { s = await createScenario(); });
  afterAll(async () => { await s?.cleanup(); });

  const listObjects = async () => (await s.userA.client.storage.from(WORK_FILES_BUCKET).list(`${s.userA.id}/${s.workA}`)).data ?? [];
  const input = (overrides: Record<string, unknown> = {}) => ({ workId: s.workA, docType: "alvara", title: "Alvará de construção", expiresOn: "2027-01-31", ...overrides });

  it("dono sobe um PDF como alvará com validade", async () => {
    const res = await uploadDocument(s.userA.client, s.userA.id, input(), { bytes: PDF, mimeType: "application/pdf" });
    expect(res.ok).toBe(true);
    const list = await listDocuments(s.userA.client, s.workA, "2026-10-10");
    expect(list.ok && list.data.map((d) => [d.docType, d.title, d.mimeType, d.expiresOn, d.status])).toEqual([
      ["alvara", "Alvará de construção", "application/pdf", "2027-01-31", "ok"],
    ]);
    path = list.ok ? list.data[0].path : "";
    expect(path).toMatch(new RegExp(`^${s.userA.id}/${s.workA}/[0-9a-f-]{36}\\.pdf$`));
  });

  it("acompanhante lista e recebe a URL assinada", async () => {
    const invite = await createInvite(s.userA.client, s.workA, "viewer");
    if (!invite.ok) throw new Error(invite.error);
    expect((await acceptInvite(s.userB.client, invite.data.token)).ok).toBe(true);
    const list = await listDocuments(s.userB.client, s.workA);
    expect(list.ok && list.data.map((d) => d.path)).toEqual([path]);
    const urls = await signedWorkFileUrls(s.userB.client, [path]);
    const response = await fetch(urls[path]);
    expect(response.status).toBe(200);
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(PDF);
    // acompanhante só lê
    expect((await uploadDocument(s.userB.client, s.userA.id, input({ title: "Do acompanhante" }), { bytes: PDF, mimeType: "application/pdf" })).ok).toBe(false);
  });

  it("dono corrige título, tipo e validade sem trocar o arquivo; acompanhante não corrige", async () => {
    const list = await listDocuments(s.userA.client, s.workA);
    if (!list.ok) throw new Error(list.error);
    const id = list.data[0].id;
    const change = input({ docType: "contrato", title: "Contrato revisado", expiresOn: null });
    expect((await updateDocument(s.userB.client, id, change)).ok).toBe(false);
    expect((await updateDocument(s.userA.client, id, { ...change, title: "" })).ok).toBe(false);
    expect((await updateDocument(s.userA.client, id, change)).ok).toBe(true);
    const after = await listDocuments(s.userA.client, s.workA);
    expect(after.ok && after.data.map((d) => [d.docType, d.title, d.expiresOn, d.path])).toEqual([["contrato", "Contrato revisado", null, path]]);
    expect((await updateDocument(s.userA.client, id, input())).ok).toBe(true);
  });

  it("lançador não lista nem envia; estranho não lista", async () => {
    const launcher = await s.addUser();
    const invite = await createInvite(s.userA.client, s.workA, "launcher");
    if (!invite.ok) throw new Error(invite.error);
    expect((await acceptInvite(launcher.client, invite.data.token)).ok).toBe(true);
    const before = (await listObjects()).length;
    expect(await listDocuments(launcher.client, s.workA)).toEqual({ ok: true, data: [] });
    expect(await signedWorkFileUrls(launcher.client, [path])).toEqual({});
    const upload = await uploadDocument(launcher.client, s.userA.id, input({ title: "Do lançador" }), { bytes: PDF, mimeType: "application/pdf" });
    expect(upload.ok).toBe(false);
    // recusado antes do upload: nenhum objeto órfão na pasta da obra
    expect(await listObjects()).toHaveLength(before);

    const stranger = await s.addUser();
    expect(await listDocuments(stranger.client, s.workA)).toEqual({ ok: true, data: [] });
  });

  it("documentUrl dá um link novo a quem pode ler e recusa os demais", async () => {
    const list = await listDocuments(s.userA.client, s.workA);
    const id = list.ok ? list.data[0].id : "";
    for (const reader of [s.userA, s.userB]) {
      const res = await documentUrl(reader.client, s.workA, id);
      if (!res.ok) throw new Error(res.error);
      expect(new Uint8Array(await (await fetch(res.data.url)).arrayBuffer())).toEqual(PDF);
    }
    const stranger = await s.addUser();
    const launcher = await s.addUser();
    const invite = await createInvite(s.userA.client, s.workA, "launcher");
    if (!invite.ok) throw new Error(invite.error);
    expect((await acceptInvite(launcher.client, invite.data.token)).ok).toBe(true);
    for (const refused of [stranger, launcher]) {
      expect(await documentUrl(refused.client, s.workA, id)).toEqual({ ok: false, error: "Documento não encontrado." });
    }
    // documento de outra obra não sai pela obra errada
    expect((await documentUrl(s.userA.client, s.workB, id)).ok).toBe(false);
  });

  it("recusa 16 MiB, .exe renomeado para .pdf e caminho com ../ sem gravar no Storage", async () => {
    const before = (await listObjects()).length;
    const big = await uploadDocument(s.userA.client, s.userA.id, input(), { bytes: new Uint8Array(16 * 1024 * 1024), mimeType: "application/pdf" });
    expect(big).toEqual({ ok: false, error: "O arquivo deve ter entre 1 byte e 15 MiB." });
    const exe = await uploadDocument(s.userA.client, s.userA.id, input(), { bytes: EXE, mimeType: "application/pdf" });
    expect(exe.ok).toBe(false);
    // o caminho no Storage é montado de ids validados como uuid: "../" em qualquer parte é recusado
    const traversal = await uploadDocument(s.userA.client, s.userA.id, input({ workId: `${s.workA}/../${s.workB}` }), { bytes: PDF, mimeType: "application/pdf" });
    expect(traversal.ok).toBe(false);
    const ownerTraversal = await uploadDocument(s.userA.client, `../${s.userB.id}`, input(), { bytes: PDF, mimeType: "application/pdf" });
    expect(ownerTraversal.ok).toBe(false);
    expect(await listObjects()).toHaveLength(before);
    expect((await s.userB.client.storage.from(WORK_FILES_BUCKET).list(`${s.userB.id}/${s.workB}`)).data ?? []).toEqual([]);
    const list = await listDocuments(s.userA.client, s.workA);
    expect(list.ok && list.data).toHaveLength(1);
  });
});
