/**
 * Lógica pura do rascunho offline de despesa (sem IndexedDB, testável em Node).
 * Só campos de texto: fotos e áudio nunca entram (decisão de privacidade, ver docs/operations/pwa.md).
 */

export const DRAFT_FIELDS = [
  "workId",
  "categoryId",
  "occurredOn",
  "amount",
  "description",
  "counterparty",
  "notes",
  "paid",
  "dueOn",
  "installments",
] as const;

export type DraftField = (typeof DRAFT_FIELDS)[number];
export type DraftFields = Record<DraftField, string>;
export interface ExpenseDraft extends DraftFields {
  id: string;
  createdAt: number;
}

export const QUEUED_MESSAGE = "Sem sinal. Despesa guardada neste aparelho e enviada quando voltar a conexão.";
export const PHOTOS_OFFLINE_MESSAGE = "Sem sinal. Tire a foto de novo quando tiver sinal.";
export const EDIT_OFFLINE_MESSAGE = "Sem sinal. Tente de novo quando voltar a conexão.";

const NETWORK_MESSAGE = /failed to fetch|load failed|networkerror|network request failed|network connection was lost/i;

/** A falha é de rede? `online` é `navigator.onLine`. Erro de validação ou de servidor não conta. */
export function isNetworkFailure(error: unknown, online: boolean): boolean {
  if (!online) return true;
  if (!(error instanceof Error)) return false;
  return error.name === "TypeError" && NETWORK_MESSAGE.test(error.message);
}

export function draftFromFormData(formData: FormData): DraftFields {
  const fields = {} as DraftFields;
  for (const key of DRAFT_FIELDS) {
    const value = formData.get(key);
    fields[key] = typeof value === "string" ? value : "";
  }
  return fields;
}

/** Formulário que a action espera. Já vai com confirmDuplicate: o usuário decidiu lançar. */
export function draftToFormData(draft: DraftFields): FormData {
  const body = new FormData();
  for (const key of DRAFT_FIELDS) body.set(key, draft[key]);
  body.set("confirmDuplicate", "1");
  return body;
}

export type OfflineDecision = "queue" | "photos" | "edit";

/** Despesa nova só com texto vai para a fila; com foto ou em edição, não. */
export function offlineDecision(formData: FormData): OfflineDecision {
  if (formData.getAll("receipt").some((file) => file instanceof File && file.size > 0)) return "photos";
  const id = formData.get("id");
  if (typeof id === "string" && id) return "edit";
  return "queue";
}

export function sortDrafts<T extends { createdAt: number; id: string }>(drafts: readonly T[]): T[] {
  return [...drafts].sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
}

export function draftsForWork<T extends { workId: string }>(drafts: readonly T[], workId?: string): T[] {
  return workId ? drafts.filter((draft) => draft.workId === workId) : [...drafts];
}

export function pendingLabel(count: number): string {
  return `${count} ${count === 1 ? "despesa aguardando" : "despesas aguardando"} sinal`;
}
