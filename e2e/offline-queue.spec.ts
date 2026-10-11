import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import ts from "typescript";
import { expect, test, type Page } from "@playwright/test";
import type * as Queue from "../src/modules/expenses/offline-queue";

async function loadQueue(page: Page) {
  // A separate origin and browser context: no application session or saved drafts.
  await page.route("http://localhost/offline-test", (route) => route.fulfill({ contentType: "text/html", body: "<!doctype html><title>Offline queue test</title>" }));
  await page.goto("http://localhost/offline-test");
  const compile = (file: string) => ts.transpileModule(readFileSync(resolve(file), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  await page.evaluate(({ draft, queue }) => {
    const d = { exports: {} };
    new Function("module", "exports", draft)(d, d.exports);
    const q = { exports: {} };
    new Function("require", "module", "exports", queue)(() => d.exports, q, q.exports);
    (window as typeof window & { draftQueue: typeof Queue }).draftQueue = q.exports as typeof Queue;
  }, { draft: compile("src/modules/expenses/offline-draft.ts"), queue: compile("src/modules/expenses/offline-queue.ts") });
}

test.beforeEach(async ({ page }) => loadQueue(page));

test("offline save rejects an aborted native transaction without confirming a draft", async ({ page }) => {
  const result = await page.evaluate(async () => {
    const api = (window as typeof window & { draftQueue: typeof Queue }).draftQueue;
    let notifications = 0;
    window.addEventListener(api.DRAFTS_CHANGED, () => notifications++);
    const add = IDBObjectStore.prototype.add;
    IDBObjectStore.prototype.add = function (...args) {
      const request = add.apply(this, args);
      request.addEventListener("success", () => this.transaction.abort());
      return request;
    };
    let rejected = false;
    try {
      await api.enqueueDraft("user", { workId: "work", categoryId: "category", occurredOn: "2026-10-10", amount: "15,00", description: "Cimento", counterparty: "", notes: "", paid: "true", dueOn: "", installments: "1" });
    } catch {
      rejected = true;
    } finally {
      IDBObjectStore.prototype.add = add;
    }
    return { rejected, notifications, saved: (await api.listDrafts("user")).length };
  });
  expect(result).toEqual({ rejected: true, notifications: 0, saved: 0 });
});

test("offline save confirms a committed draft that survives reopening IndexedDB", async ({ page }) => {
  const result = await page.evaluate(async () => {
    const api = (window as typeof window & { draftQueue: typeof Queue }).draftQueue;
    let notifications = 0;
    window.addEventListener(api.DRAFTS_CHANGED, () => notifications++);
    await api.enqueueDraft("user", { workId: "work", categoryId: "category", occurredOn: "2026-10-10", amount: "15,00", description: "Cimento", counterparty: "", notes: "", paid: "true", dueOn: "", installments: "1" });
    const saved = await api.listDrafts("user");
    return { notifications, descriptions: saved.map((d) => d.description), otherUserCount: (await api.listDrafts("other-user")).length };
  });
  expect(result).toEqual({ notifications: 1, descriptions: ["Cimento"], otherUserCount: 0 });
});
