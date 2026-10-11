import { createClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database } from "@/types/database.generated";
import { attachReceipt, listReceipts, removeReceipt } from "@/modules/expenses/receipts";
import { listWorkReceipts } from "@/modules/expenses/receipt-gallery";
import { saveExpense } from "@/modules/expenses/service";
import { createScenario, getLocalCredentials, type Scenario } from "../helpers/scenario";

describe("receipt failure regressions with local storage", () => {
  let s: Scenario;
  let expenseId: string;
  beforeAll(async () => {
    s = await createScenario();
    const expense = await saveExpense(s.userA.client, s.userA.id, { workId: s.workA, categoryId: s.categoryA, occurredOn: "2026-10-10", amountCents: 1500, description: "Nota de teste" });
    if (!expense.ok) throw new Error(expense.error);
    expenseId = expense.data.id;
  });
  afterAll(async () => { await s?.cleanup(); });

  async function attach() {
    const receipt = await attachReceipt(s.userA.client, s.userA.id, expenseId, { bytes: new TextEncoder().encode("%PDF-1.4 test"), mimeType: "application/pdf" });
    if (!receipt.ok) throw new Error(receipt.error);
    return { id: receipt.data.id, path: `${s.userA.id}/${expenseId}/${receipt.data.id}.pdf` };
  }

  it("preserves the actual stored PDF when the database deletion request fails", async () => {
    const receipt = await attach();
    try {
      const { url, publishableKey } = getLocalCredentials();
      const { data } = await s.userA.client.auth.getSession();
      if (!data.session) throw new Error("Missing test session");
      const token = data.session.access_token;
      const failing = createClient<Database>(url, publishableKey, {
        auth: { persistSession: false, autoRefreshToken: false },
        global: {
          headers: { Authorization: `Bearer ${token}` },
          fetch: (input, init) => {
            if (new URL(String(input)).pathname === "/rest/v1/receipts" && init?.method === "DELETE") {
              return Promise.resolve(new Response(JSON.stringify({ message: "Controlled delete failure", code: "XX000" }), { status: 400, headers: { "Content-Type": "application/json" } }));
            }
            return fetch(input, init);
          },
        },
      });
      expect((await removeReceipt(failing, receipt.id)).ok).toBe(false);
      expect((await s.userA.client.from("receipts").select("id").eq("id", receipt.id)).data).toEqual([{ id: receipt.id }]);
      const file = await s.userA.client.storage.from("receipts").download(receipt.path);
      expect(file.error).toBeNull();
      expect(await file.data!.text()).toBe("%PDF-1.4 test");
    } finally {
      await removeReceipt(s.userA.client, receipt.id);
    }
  });

  it("reports a missing original returned as an individual storage signing error", async () => {
    const receipt = await attach();
    try {
      expect((await s.userA.client.storage.from("receipts").remove([receipt.path])).error).toBeNull();
      expect(await listReceipts(s.userA.client, expenseId)).toEqual({ items: [], failed: true });
      expect(await listWorkReceipts(s.userA.client, s.workA)).toMatchObject({ items: [], total: 1, failed: true });
    } finally {
      await removeReceipt(s.userA.client, receipt.id);
    }
  });
});
