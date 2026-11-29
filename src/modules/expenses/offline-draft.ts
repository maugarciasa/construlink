import type { ActionState } from "@/modules/shared/result";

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
export type DraftFields = Record<DraftField, string> & { creationKey?: string; itemsJson?: string };
/** `userId`, `lastError` e `attempts` são controle local: ficam fora de DRAFT_FIELDS e nunca vão para a action. */
export interface ExpenseDraft extends DraftFields {
  id: string;
  userId: string;
  createdAt: number;
  lastError?: string;
  attempts?: number;
}

/** Falhas não bloqueantes seguidas antes de o envio automático desistir do rascunho (ele vira falho e espera ação do usuário). */
export const MAX_AUTOMATIC_ATTEMPTS = 10;

export const QUEUED_MESSAGE = "Sem sinal. Despesa guardada neste aparelho e enviada quando voltar a conexão.";
export const PHOTOS_OFFLINE_MESSAGE = "Sem sinal. Tire a foto de novo quando tiver sinal.";
export const EDIT_OFFLINE_MESSAGE = "Sem sinal. Tente de novo quando voltar a conexão.";
export const ACTION_FAILED_MESSAGE = "Não foi possível concluir. Tente de novo.";

const NETWORK_MESSAGE = /failed to fetch|load failed|networkerror|network request failed|network connection was lost/i;

/** A falha é de rede? `online` é `navigator.onLine`. Erro de validação ou de servidor não conta. */
export function isNetworkFailure(error: unknown, online: boolean): boolean {
  if (!online) return true;
  if (!(error instanceof Error)) return false;
  return error.name === "TypeError" && NETWORK_MESSAGE.test(error.message);
}

// Falha de rede vira o aviso offline; qualquer outro erro vira uma mensagem genérica (nunca derruba o formulário).
export function offlineMessageOrThrow(error: unknown, online = navigator.onLine): string {
  if (isNetworkFailure(error, online)) return EDIT_OFFLINE_MESSAGE;
  return ACTION_FAILED_MESSAGE;
}

export function draftFromFormData(formData: FormData): DraftFields {
  const fields = {} as DraftFields;
  for (const key of DRAFT_FIELDS) {
    const value = formData.get(key);
    fields[key] = typeof value === "string" ? value : "";
  }
  const creationKey = formData.get("creationKey");
  if (typeof creationKey === "string" && creationKey) fields.creationKey = creationKey;
  const itemsJson = formData.get("itemsJson");
  if (typeof itemsJson === "string" && itemsJson) fields.itemsJson = itemsJson;
  return fields;
}

/** Formulário que a action espera. Já vai com confirmDuplicate: o usuário decidiu lançar. */
export function draftToFormData(draft: DraftFields & { id?: string }): FormData {
  const body = new FormData();
  for (const key of DRAFT_FIELDS) body.set(key, draft[key]);
  // Existing drafts predate creationKey; their stable local id identifies the command.
  if (draft.creationKey || draft.id) body.set("creationKey", draft.creationKey || draft.id!);
  if (draft.itemsJson) body.set("itemsJson", draft.itemsJson);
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

export function draftsForUser<T extends { userId: string }>(drafts: readonly T[], userId: string): T[] {
  return drafts.filter((draft) => draft.userId === userId);
}

/** O erro vale para a fila toda (parar) ou só para aquele rascunho (marcar e seguir)? */
export function isBlockingError(state: Pick<ActionState, "code">): boolean {
  return state.code === "signed_out";
}

/** Envio automático: rascunhos que ainda têm tentativas, do mais antigo ao mais novo. Um erro anterior não tira o rascunho da fila. */
export function syncableDrafts<T extends { createdAt: number; id: string; attempts?: number }>(drafts: readonly T[]): T[] {
  return sortDrafts(drafts.filter((draft) => (draft.attempts ?? 0) < MAX_AUTOMATIC_ATTEMPTS));
}

/** Rascunhos que esgotaram as tentativas automáticas: só saem com reenvio manual ou descarte. */
export function failedDrafts<T extends { createdAt: number; id: string; attempts?: number }>(drafts: readonly T[]): T[] {
  return sortDrafts(drafts.filter((draft) => (draft.attempts ?? 0) >= MAX_AUTOMATIC_ATTEMPTS));
}
