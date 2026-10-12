import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Database } from "@/types/database.generated";
import { attachReceipts, deleteExpenseWithReceipts, removeReceipt } from "@/modules/expenses/receipts";
import { saveExpense } from "@/modules/expenses/service";
import { createScenario, getLocalCredentials, type Scenario } from "../helpers/scenario";

describe("receipt retries", () => {
  let s: Scenario;
  let expenseId: string;
  const files = Array.from({ length: 5 }, () => ({ bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]), mimeType: "image/png" }));
  beforeEach(async () => {
    s = await createScenario();
    const saved = await saveExpense(s.userA.client, s.userA.id, { workId: s.workA, categoryId: s.categoryA, occurredOn: "2026-10-07", amountCents: 1000, description: "Receipt retry" });
    if (!saved.ok) throw new Error(saved.error);
    expenseId = saved.data.id;
  });
  afterEach(async () => {
    const objects = await s.userA.client.storage.from("receipts").list(`${s.userA.id}/${expenseId}`);
    const paths = (objects.data ?? []).map((object) => `${s.userA.id}/${expenseId}/${object.name}`);
    if (paths.length) await s.userA.client.storage.from("receipts").remove(paths);
    await s.cleanup();
  });

  it("replays the same five attachments without adding rows or storage objects", async () => {
    const key = randomUUID();
    const first = await attachReceipts(s.userA.client, s.userA.id, expenseId, files, key);
    expect(first.ok).toBe(true);
    expect(await attachReceipts(s.userA.client, s.userA.id, expenseId, files, key)).toEqual(first);
    expect((await s.userA.client.from("receipts").select("id").eq("expense_id", expenseId)).data).toHaveLength(5);
    expect((await s.userA.client.storage.from("receipts").list(`${s.userA.id}/${expenseId}`)).data).toHaveLength(5);
    // Reusing a key does not exempt genuinely new files from the five-photo limit.
    expect((await attachReceipts(s.userA.client, s.userA.id, expenseId, [{ bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 4, 5, 6]), mimeType: "image/png" }], key)).ok).toBe(false);
    expect((await s.userA.client.from("receipts").select("id").eq("expense_id", expenseId)).data).toHaveLength(5);
  });

  it("does not roll back an existing attachment when a later file fails during replay", async () => {
    const key = randomUUID();
    const first = await attachReceipts(s.userA.client, s.userA.id, expenseId, files.slice(0, 1), key);
    expect(first.ok).toBe(true);
    const replay = await attachReceipts(s.userA.client, s.userA.id, expenseId, [files[0], { bytes: files[0].bytes, mimeType: "text/html" }], key);
    expect(replay.ok).toBe(false);
    expect(await attachReceipts(s.userA.client, s.userA.id, expenseId, files.slice(0, 1), key)).toEqual(first);
    expect((await s.userA.client.from("receipts").select("id").eq("expense_id", expenseId)).data).toHaveLength(1);
    expect((await s.userA.client.storage.from("receipts").list(`${s.userA.id}/${expenseId}`)).data).toHaveLength(1);
  });

  it("concurrent retries reuse the same attachment ids", async () => {
    const key = randomUUID();
    const results = await Promise.all(Array.from({ length: 3 }, () => attachReceipts(s.userA.client, s.userA.id, expenseId, files, key)));
    expect(results.every((result) => result.ok)).toBe(true);
    expect(results[1]).toEqual(results[0]);
    expect(results[2]).toEqual(results[0]);
    expect((await s.userA.client.from("receipts").select("id").eq("expense_id", expenseId)).data).toHaveLength(5);
    expect((await s.userA.client.storage.from("receipts").list(`${s.userA.id}/${expenseId}`)).data).toHaveLength(5);
  });

  async function failingStorage() {
    const credentials = getLocalCredentials();
    const { data } = await s.userA.client.auth.getSession();
    return createClient<Database>(credentials.url, credentials.publishableKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        headers: { Authorization: `Bearer ${data.session!.access_token}` },
        fetch: async (input, init) => {
          if (init?.method === "DELETE" && String(input).includes("/storage/v1/object/receipts")) {
            return new Response(JSON.stringify({ statusCode: "503", error: "Unavailable", message: "Injected Storage outage" }), { status: 503, headers: { "Content-Type": "application/json" } });
          }
          return fetch(input, init);
        },
      },
    });
  }

  it("removes the receipt row when Storage cleanup fails, leaving an orphan that can be cleaned later", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const attached = await attachReceipts(s.userA.client, s.userA.id, expenseId, files.slice(0, 1));
    if (!attached.ok) throw new Error(attached.error);
    const id = attached.data.ids[0];
    const path = (await s.userA.client.from("receipts").select("storage_path").eq("id", id).single()).data!.storage_path;
    expect((await removeReceipt(await failingStorage(), id)).ok).toBe(true);
    expect((await s.userA.client.from("receipts").select("id").eq("id", id)).data).toEqual([]);
    expect((await s.userA.client.storage.from("receipts").download(path)).error).toBeNull();
    expect((await s.userA.client.storage.from("receipts").remove([path])).error).toBeNull();
    expect((await s.userA.client.storage.from("receipts").download(path)).error).not.toBeNull();
  });

  it("a Storage failure after the delete leaves only an orphan object, never an expense without its photos", async () => {
    await attachReceipts(s.userA.client, s.userA.id, expenseId, files.slice(0, 1));
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await deleteExpenseWithReceipts(await failingStorage(), expenseId)).toEqual({ ok: true, data: undefined });
    expect((await s.userA.client.from("expenses").select("id").eq("id", expenseId)).data).toEqual([]);
    expect((await s.userA.client.from("receipts").select("id").eq("expense_id", expenseId)).data).toEqual([]);
  });
});
