import { createClient } from "@supabase/supabase-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Database } from "@/types/database.generated";
import { listReceipts, removeReceipt } from "@/modules/expenses/receipts";
import { listWorkReceipts } from "@/modules/expenses/receipt-gallery";

const original = "owner/expense/receipt.jpg";
const thumbnail = `${original}.thumb.webp`;
const receipt = {
  id: "receipt", storage_path: original, mime_type: "image/jpeg",
  expenses: { id: "expense", work_id: "work", description: "Cimento", counterparty: null, occurred_on: "2026-10-10", amount_cents: 1500 },
};

// Exercise the real SDK and service against controlled HTTP failures.
function fixture(options: { deleteError?: boolean; deleteDenied?: boolean; storageError?: boolean; readError?: boolean; signingError?: boolean; missingOriginal?: boolean; missingThumbnail?: boolean; empty?: boolean } = {}) {
  const state = { rows: options.empty ? [] : [receipt], objects: new Set([original, thumbnail]) };
  const json = (body: unknown, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } });
  const db = createClient<Database>("https://receipt-test.invalid", "test-key", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: async (input, init) => {
      const url = new URL(String(input));
      if (url.pathname === "/rest/v1/receipts") {
        if (init?.method === "DELETE") {
          if (options.deleteError) return json({ message: "Delete failed", code: "XX000" }, 400);
          if (options.deleteDenied) return json([]);
          const deleted = state.rows;
          state.rows = [];
          return json(deleted);
        }
        if (options.readError) return json({ message: "Read failed", code: "XX000" }, 400);
        return json(state.rows, 200, { "Content-Range": state.rows.length ? "0-0/1" : "*/0" });
      }
      if (url.pathname === "/storage/v1/object/sign/receipts") {
        if (options.signingError) return json({ message: "Signing failed" }, 500);
        const { paths } = JSON.parse(String(init?.body)) as { paths: string[] };
        return json(paths.map((p) => {
          const missing = (p === original && options.missingOriginal) || (p === thumbnail && options.missingThumbnail);
          return { path: p, signedURL: missing ? null : `/object/sign/receipts/${p}?token=test`, error: missing ? "Object not found" : null };
        }));
      }
      if (url.pathname === "/storage/v1/object/receipts" && init?.method === "DELETE") {
        if (options.storageError) return json({ message: "Storage failed" }, 500);
        const { prefixes } = JSON.parse(String(init.body)) as { prefixes: string[] };
        for (const p of prefixes) state.objects.delete(p);
        return json(prefixes.map((name) => ({ name })));
      }
      throw new Error(`Unexpected request: ${init?.method} ${url.pathname}`);
    } },
  });
  return { db, state };
}

afterEach(() => vi.restoreAllMocks());

describe("receipt removal failures", () => {
  it.each([{ deleteError: true }, { deleteDenied: true }])("keeps the original and thumbnail when the row cannot be deleted: %j", async (options) => {
    const { db, state } = fixture(options);
    expect((await removeReceipt(db, "receipt")).ok).toBe(false);
    expect(state.rows).toHaveLength(1);
    expect([...state.objects]).toEqual([original, thumbnail]);
  });

  it("removes the row and both stored objects", async () => {
    const { db, state } = fixture();
    expect((await removeReceipt(db, "receipt")).ok).toBe(true);
    expect(state.rows).toEqual([]);
    expect(state.objects.size).toBe(0);
  });

  it("completes the logical removal if storage cleanup fails, leaving no broken receipt row", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { db, state } = fixture({ storageError: true });
    expect((await removeReceipt(db, "receipt")).ok).toBe(true);
    expect(state.rows).toEqual([]);
    expect(state.objects.size).toBe(2);
  });
});

describe("receipt loading failures", () => {
  it("reports a detail query failure instead of an empty list", async () => {
    const { db } = fixture({ readError: true });
    expect(await listReceipts(db, "expense")).toMatchObject({ items: [], failed: true });
  });

  it.each([{ signingError: true }, { missingOriginal: true }])("reports unavailable originals in both detail and gallery: %j", async (options) => {
    const { db } = fixture(options);
    expect(await listWorkReceipts(db, "work")).toMatchObject({ items: [], total: 1, failed: true });
    expect(await listReceipts(db, "expense")).toMatchObject({ items: [], failed: true });
  });

  it("falls back to the original for a missing optional thumbnail without flagging a failure", async () => {
    const { db } = fixture({ missingThumbnail: true });
    const gallery = await listWorkReceipts(db, "work");
    expect(gallery.failed).toBe(false);
    expect(gallery.items).toHaveLength(1);
    expect(gallery.items[0].thumbUrl).toBe(gallery.items[0].url);
    const detail = await listReceipts(db, "expense");
    expect(detail).toMatchObject({ failed: false, items: [{ id: "receipt" }] });
  });

  it("distinguishes an empty expense from a failed read", async () => {
    const { db } = fixture({ empty: true });
    expect(await listReceipts(db, "expense")).toEqual({ items: [], failed: false });
    expect(await listWorkReceipts(db, "work")).toMatchObject({ items: [], total: 0, failed: false });
  });
});
