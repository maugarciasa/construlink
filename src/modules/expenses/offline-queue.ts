"use client";

import { draftsForWork, sortDrafts, type DraftFields, type ExpenseDraft } from "./offline-draft";

const DB_NAME = "construlink-drafts";
const STORE = "expenses";
export const DRAFTS_CHANGED = "construlink:drafts-changed";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: "id" });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const request = work(db.transaction(STORE, mode).objectStore(STORE));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}

function notify() {
  window.dispatchEvent(new Event(DRAFTS_CHANGED));
}

export async function enqueueDraft(fields: DraftFields): Promise<void> {
  const draft: ExpenseDraft = { ...fields, id: crypto.randomUUID(), createdAt: Date.now() };
  await run("readwrite", (store) => store.add(draft));
  notify();
}

export async function listDrafts(workId?: string): Promise<ExpenseDraft[]> {
  const all = await run("readonly", (store) => store.getAll() as IDBRequest<ExpenseDraft[]>);
  return sortDrafts(draftsForWork(all, workId));
}

export async function removeDraft(id: string): Promise<void> {
  await run("readwrite", (store) => store.delete(id));
  notify();
}
