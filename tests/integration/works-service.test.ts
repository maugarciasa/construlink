import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createScenario, type Scenario } from "../helpers/scenario";
import { uploadDocument } from "@/modules/documents/service";
import { WORK_FILES_BUCKET } from "@/modules/documents/work-files";
import { archiveWork, createWork, deleteWork, unarchiveWork, updateWork } from "@/modules/works/service";

describe("works service", () => {
  let s: Scenario;
  beforeAll(async () => { s = await createScenario(); });
  afterAll(async () => { await s?.cleanup(); });

  it("createWork creates the work and the 5 default categories", async () => {
    const res = await createWork(s.userA.client, s.userA.id, { name: "  Casa nova " });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const work = await s.userA.client.from("works").select("name,status").eq("id", res.data.id).single();
    expect(work.data).toEqual({ name: "Casa nova", status: "active" });
    const cats = await s.userA.client.from("categories").select("name,kind").eq("work_id", res.data.id).order("position");
    expect(cats.data?.map((c) => c.name)).toEqual(["Materiais", "Mão de obra", "Serviços", "Documentação", "Outros"]);
    expect(cats.data?.[1].kind).toBe("labor");
  });

  it("createWork rejects an empty name without touching the DB", async () => {
    const before = await s.userA.client.from("works").select("id", { count: "exact", head: true });
    const res = await createWork(s.userA.client, s.userA.id, { name: " " });
    expect(res.ok).toBe(false);
    const after = await s.userA.client.from("works").select("id", { count: "exact", head: true });
    expect(after.count).toBe(before.count);
  });

  it("createWork with a foreign owner id leaves nothing behind", async () => {
    const res = await createWork(s.userA.client, s.userB.id, { name: "Fantasma" });
    expect(res.ok).toBe(false);
    const found = await s.userA.client.from("works").select("id").eq("name", "Fantasma");
    expect(found.data).toEqual([]);
  });

  it("updateWork renames; another user cannot", async () => {
    expect((await updateWork(s.userA.client, s.workA, { name: "Renomeada" })).ok).toBe(true);
    expect((await s.userA.client.from("works").select("name").eq("id", s.workA).single()).data?.name).toBe("Renomeada");
    expect((await updateWork(s.userB.client, s.workA, { name: "Invadida" })).ok).toBe(false);
    expect((await s.userA.client.from("works").select("name").eq("id", s.workA).single()).data?.name).toBe("Renomeada");
  });

  it("archives and unarchives", async () => {
    expect((await archiveWork(s.userA.client, s.workA)).ok).toBe(true);
    expect((await s.userA.client.from("works").select("status").eq("id", s.workA).single()).data?.status).toBe("archived");
    expect((await unarchiveWork(s.userA.client, s.workA)).ok).toBe(true);
    expect((await s.userA.client.from("works").select("status").eq("id", s.workA).single()).data?.status).toBe("active");
  });

  it("deleteWork refuses a work with expenses and keeps it intact", async () => {
    const ins = await s.userA.client.from("expenses").insert({ owner_id: s.userA.id, work_id: s.workA, category_id: s.categoryA, amount_cents: 100, description: "x" });
    expect(ins.error).toBeNull();
    const res = await deleteWork(s.userA.client, s.workA);
    expect(res).toEqual({ ok: false, error: "A obra tem despesas. Arquive em vez de excluir." });
    expect((await s.userA.client.from("works").select("id").eq("id", s.workA)).data).toHaveLength(1);
  });

  it("deleteWork removes an empty work with its categories; other user cannot", async () => {
    const created = await createWork(s.userA.client, s.userA.id, { name: "Vazia" });
    if (!created.ok) throw new Error("setup");
    expect((await deleteWork(s.userB.client, created.data.id)).ok).toBe(false);
    expect((await deleteWork(s.userA.client, created.data.id)).ok).toBe(true);
    expect((await s.userA.client.from("works").select("id").eq("id", created.data.id)).data).toEqual([]);
    expect((await s.userA.client.from("categories").select("id").eq("work_id", created.data.id)).data).toEqual([]);
  });

  it("deleteWork removes stored work_files objects when deleting an empty work", async () => {
    const created = await createWork(s.userA.client, s.userA.id, { name: "Com Documento" });
    if (!created.ok) throw new Error("setup");
    const uploaded = await uploadDocument(
      s.userA.client,
      s.userA.id,
      { workId: created.data.id, docType: "alvara", title: "Alvará", expiresOn: null },
      { bytes: new TextEncoder().encode("%PDF-1.4\n%%EOF"), mimeType: "application/pdf" },
    );
    if (!uploaded.ok) throw new Error(uploaded.error);

    const fileRow = await s.userA.client.from("work_files").select("storage_path").eq("id", uploaded.data.id).single();
    if (fileRow.error) throw fileRow.error;
    const before = await s.userA.client.storage.from(WORK_FILES_BUCKET).download(fileRow.data.storage_path);
    expect(before.error).toBeNull();

    expect((await deleteWork(s.userA.client, created.data.id)).ok).toBe(true);
    const after = await s.userA.client.storage.from(WORK_FILES_BUCKET).download(fileRow.data.storage_path);
    expect(after.error).not.toBeNull();
  });
});
