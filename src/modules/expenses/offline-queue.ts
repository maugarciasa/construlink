"use client";

import { draftsForUser, draftsForWork, sortDrafts, type DraftFields, type ExpenseDraft } from "./offline-draft";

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
      const transaction = db.transaction(STORE, mode);
      const request = work(transaction.objectStore(STORE));
      // Request success precedes commit; an abort must never confirm a saved draft.
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error ?? new DOMException("Gravação cancelada.", "AbortError"));
      transaction.onerror = () => reject(transaction.error ?? request.error);
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}

function notify() {
  window.dispatchEvent(new Event(DRAFTS_CHANGED));
}

export async function enqueueDraft(userId: string, fields: DraftFields): Promise<void> {
  const draft: ExpenseDraft = { ...fields, userId, id: crypto.randomUUID(), createdAt: Date.now() };
  await run("readwrite", (store) => store.add(draft));
  notify();
}

/** Só os rascunhos do usuário informado: em aparelho compartilhado, um não enxerga o do outro. */
export async function listDrafts(userId: string, workId?: string): Promise<ExpenseDraft[]> {
  const all = await run("readonly", (store) => store.getAll() as IDBRequest<ExpenseDraft[]>);
  return sortDrafts(draftsForWork(draftsForUser(all, userId), workId));
}

/** Registra uma tentativa que falhou; o rascunho continua na fila até esgotar MAX_AUTOMATIC_ATTEMPTS. */
export async function markDraftFailed(draft: ExpenseDraft, lastError: string): Promise<void> {
  await run("readwrite", (store) => store.put({ ...draft, lastError, attempts: (draft.attempts ?? 0) + 1 }));
  notify();
}

/** Reenvio manual: zera as tentativas para o envio automático voltar a cuidar do rascunho. */
export async function resetDraftAttempts(draft: ExpenseDraft): Promise<void> {
  await run("readwrite", (store) => store.put({ ...draft, lastError: undefined, attempts: 0 }));
  notify();
}

export async function removeDraft(id: string): Promise<void> {
  await run("readwrite", (store) => store.delete(id));
  notify();
}

/** Logout: apaga os rascunhos do usuário que está saindo. */
export async function clearDrafts(userId: string): Promise<void> {
  for (const draft of await listDrafts(userId)) await removeDraft(draft.id);
}
