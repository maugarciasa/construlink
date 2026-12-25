import type { ExpenseItemDraftRow } from "./products";

/**
 * Rascunho do formulário de nova despesa, para sair ou recarregar sem perder o que foi digitado.
 * Só texto, por usuário e obra, neste aparelho: fotos e áudio nunca entram (ver docs/operations/pwa.md).
 * localStorage, e não IndexedDB, porque a gravação é síncrona: vale mesmo se o sistema fechar o app logo depois.
 */

export interface ExpenseFieldsState {
  amount: string;
  occurredOn: string;
  description: string;
  counterparty: string;
  notes: string;
  categoryId: string;
  paid: boolean;
  partial: boolean;
  dueOn: string;
  installments: string;
}

export interface ExpenseFormDraft {
  fields: ExpenseFieldsState;
  itemRows: ExpenseItemDraftRow[];
  itemsMode: "products" | "simple";
  modeLocked: boolean;
  customDescription: boolean;
}

/** Mudou o formato de ExpenseFormDraft? Suba a versão: o rascunho antigo é ignorado em vez de quebrar a tela. */
const PREFIX = "construlink:nova-despesa:v1:";
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export const expenseDraftKey = (userId: string, workId: string) => `${PREFIX}${userId}:${workId}`;

/** Categoria, data e forma de pagamento já vêm preenchidas: sozinhas não são um rascunho. */
export function hasDraftContent({ fields, itemRows }: Pick<ExpenseFormDraft, "fields" | "itemRows">): boolean {
  return [fields.amount, fields.description, fields.counterparty, fields.notes].some((text) => text.trim() !== "")
    || itemRows.some((row) => [row.productName, row.unitPrice, row.total].some((text) => text.trim() !== ""));
}

// Armazenamento bloqueado ou cheio nunca pode derrubar o formulário: sem rascunho ele funciona como antes.
export function writeExpenseDraft(key: string, draft: ExpenseFormDraft): void {
  try {
    localStorage.setItem(key, JSON.stringify({ ...draft, savedAt: Date.now() }));
  } catch {}
}

export function removeExpenseDraft(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {}
}

export function readExpenseDraft(key: string): ExpenseFormDraft | null {
  try {
    const stored = JSON.parse(localStorage.getItem(key) ?? "null") as (ExpenseFormDraft & { savedAt: number }) | null;
    if (stored && Date.now() - stored.savedAt <= MAX_AGE_MS && hasDraftContent(stored)) return stored;
  } catch {}
  removeExpenseDraft(key);
  return null;
}

/** Logout e exclusão da conta: apaga os rascunhos de todas as obras do usuário que está saindo. */
export function clearExpenseDrafts(userId: string): void {
  try {
    for (const key of Object.keys(localStorage)) if (key.startsWith(`${PREFIX}${userId}:`)) localStorage.removeItem(key);
  } catch {}
}
