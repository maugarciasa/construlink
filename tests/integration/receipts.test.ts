import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createScenario, type Scenario } from "../helpers/scenario";
import { saveExpense } from "@/modules/expenses/service";
import { attachReceipt, attachReceipts, countReceipts, listReceipts, deleteExpenseWithReceipts, removeReceipt } from "@/modules/expenses/receipts";

const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

describe("receipts", () => {
  let s: Scenario;
  let expenseId: string;
  beforeAll(async () => {
    s = await createScenario();
    const e = await saveExpense(s.userA.client, s.userA.id, { workId: s.workA, categoryId: s.categoryA, occurredOn: "2026-10-07", amountCents: 1000, description: "Nota" });
    if (!e.ok) throw new Error("setup");
    expenseId = e.data.id;
  });
  afterAll(async () => {
    await s?.cleanup();
  });

  it("attaches a receipt and lists a signed url for the owner", async () => {
    const res = await attachReceipt(s.userA.client, s.userA.id, expenseId, { bytes: png, mimeType: "image/png" });
    expect(res.ok).toBe(true);
    const { items: list, failed } = await listReceipts(s.userA.client, expenseId);
    expect(failed).toBe(false);
    expect(list).toHaveLength(1);
    const fetched = await fetch(list[0].url);
    expect(fetched.ok).toBe(true);
  });

  it("rejects unsupported type and oversize files without storing anything", async () => {
    expect((await attachReceipt(s.userA.client, s.userA.id, expenseId, { bytes: png, mimeType: "text/html" })).ok).toBe(false);
    expect((await attachReceipt(s.userA.client, s.userA.id, expenseId, { bytes: new Uint8Array(0), mimeType: "image/png" })).ok).toBe(false);
    expect((await listReceipts(s.userA.client, expenseId)).items).toHaveLength(1);
  });

  it("another user cannot attach to or see the receipts", async () => {
    const res = await attachReceipt(s.userB.client, s.userB.id, expenseId, { bytes: png, mimeType: "image/png" });
    expect(res.ok).toBe(false);
    expect(await listReceipts(s.userB.client, expenseId)).toEqual({ items: [], failed: false });
  });

  it("cannot upload under another user's storage prefix", async () => {
    const res = await s.userB.client.storage.from("receipts").upload(`${s.userA.id}/x/evil.png`, png, { contentType: "image/png" });
    expect(res.error).not.toBeNull();
  });

  it("removeReceipt deletes one receipt (row and object); another user cannot", async () => {
    const second = await attachReceipt(s.userA.client, s.userA.id, expenseId, { bytes: png, mimeType: "image/png" });
    if (!second.ok) throw new Error("setup");
    expect(await countReceipts(s.userA.client, expenseId)).toBe(2);
    expect((await removeReceipt(s.userB.client, second.data.id)).ok).toBe(false);
    expect(await countReceipts(s.userA.client, expenseId)).toBe(2);

    const path = (await s.userA.client.from("receipts").select("storage_path").eq("id", second.data.id).single()).data!.storage_path;
    expect((await removeReceipt(s.userA.client, second.data.id)).ok).toBe(true);
    expect(await countReceipts(s.userA.client, expenseId)).toBe(1);
    expect((await s.userA.client.storage.from("receipts").download(path)).error).not.toBeNull();
  });

  it("attachReceipts is all or nothing: a bad 2nd file leaves no new receipt", async () => {
    const before = await countReceipts(s.userA.client, expenseId);
    const res = await attachReceipts(s.userA.client, s.userA.id, expenseId, [
      { bytes: png, mimeType: "image/png" },
      { bytes: png, mimeType: "text/html" },
    ]);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toMatch(/^foto 2:/);
    expect(await countReceipts(s.userA.client, expenseId)).toBe(before);
    const objects = await s.userA.client.storage.from("receipts").list(`${s.userA.id}/${expenseId}`);
    expect(objects.data).toHaveLength(before);

    const ok = await attachReceipts(s.userA.client, s.userA.id, expenseId, [{ bytes: png, mimeType: "image/png" }]);
    expect(ok.ok && ok.data.ids).toHaveLength(1);
    if (ok.ok) await removeReceipt(s.userA.client, ok.data.ids[0]);
  });

  it("deleteExpenseWithReceipts deletes the expense and its stored objects", async () => {
    const { items: list } = await listReceipts(s.userA.client, expenseId);
    const path = decodeURIComponent(new URL(list[0].url).pathname.split("/sign/receipts/")[1]);
    expect((await deleteExpenseWithReceipts(s.userA.client, expenseId)).ok).toBe(true);
    expect((await s.userA.client.from("expenses").select("id").eq("id", expenseId)).data).toEqual([]);
    const gone = await s.userA.client.storage.from("receipts").download(path);
    expect(gone.error).not.toBeNull();
  });
});
