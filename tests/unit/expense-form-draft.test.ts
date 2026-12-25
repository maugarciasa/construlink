import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearExpenseDrafts,
  expenseDraftKey,
  hasDraftContent,
  readExpenseDraft,
  writeExpenseDraft,
  type ExpenseFormDraft,
} from "@/modules/expenses/expense-form-draft";
import { createEmptyItemRow } from "@/modules/expenses/expense-items-editor";

const blank: ExpenseFormDraft = {
  fields: { amount: "", occurredOn: "2026-12-25", description: "", counterparty: "", notes: "", categoryId: "c", paid: true, partial: false, dueOn: "", installments: "1" },
  itemRows: [createEmptyItemRow()],
  itemsMode: "products",
  modeLocked: false,
  customDescription: false,
};
const typed: ExpenseFormDraft = { ...blank, fields: { ...blank.fields, amount: "120,00" } };
const key = expenseDraftKey("ana", "obra");

/** Como no navegador: as chaves aparecem em Object.keys e os métodos não. */
class MemoryStorage {
  getItem(name: string) { return Object.hasOwn(this, name) ? (this as unknown as Record<string, string>)[name] : null; }
  setItem(name: string, value: string) { (this as unknown as Record<string, string>)[name] = value; }
  removeItem(name: string) { delete (this as unknown as Record<string, string>)[name]; }
}

describe("rascunho da nova despesa", () => {
  beforeEach(() => { vi.stubGlobal("localStorage", new MemoryStorage()); });
  afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

  it("só o que a pessoa digitou conta como rascunho", () => {
    expect(hasDraftContent(blank)).toBe(false);
    expect(hasDraftContent({ ...blank, fields: { ...blank.fields, dueOn: "2026-12-30", installments: "3" } })).toBe(false);
    expect(hasDraftContent(typed)).toBe(true);
    expect(hasDraftContent({ ...blank, itemRows: [{ ...createEmptyItemRow(), productName: "Areia" }] })).toBe(true);
  });

  it("devolve o que foi guardado, só para o mesmo usuário e a mesma obra", () => {
    writeExpenseDraft(key, typed);
    expect(readExpenseDraft(key)).toMatchObject(typed);
    expect(readExpenseDraft(expenseDraftKey("bia", "obra"))).toBeNull();
    expect(readExpenseDraft(expenseDraftKey("ana", "outra-obra"))).toBeNull();
  });

  it("esquece depois de 7 dias", () => {
    vi.useFakeTimers({ now: new Date("2026-12-01T12:00:00Z") });
    writeExpenseDraft(key, typed);
    vi.setSystemTime(new Date("2026-12-08T11:00:00Z"));
    expect(readExpenseDraft(key)).not.toBeNull();
    vi.setSystemTime(new Date("2026-12-08T13:00:00Z"));
    expect(readExpenseDraft(key)).toBeNull();
    expect(localStorage.getItem(key)).toBeNull();
  });

  it("descarta conteúdo corrompido em vez de quebrar a tela", () => {
    for (const broken of ["{", "1", '{"savedAt":9999999999999}']) {
      localStorage.setItem(key, broken);
      expect(readExpenseDraft(key)).toBeNull();
      expect(localStorage.getItem(key)).toBeNull();
    }
  });

  it("sair da conta apaga os rascunhos de todas as obras daquele usuário e de mais ninguém", () => {
    writeExpenseDraft(key, typed);
    writeExpenseDraft(expenseDraftKey("ana", "outra-obra"), typed);
    writeExpenseDraft(expenseDraftKey("bia", "obra"), typed);
    localStorage.setItem("tema", "escuro");
    clearExpenseDrafts("ana");
    expect(Object.keys(localStorage).sort()).toEqual([expenseDraftKey("bia", "obra"), "tema"]);
  });

  it("armazenamento bloqueado não derruba o formulário", () => {
    vi.stubGlobal("localStorage", { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("full"); }, removeItem() { throw new Error("blocked"); } });
    expect(() => writeExpenseDraft(key, typed)).not.toThrow();
    expect(readExpenseDraft(key)).toBeNull();
    expect(() => clearExpenseDrafts("ana")).not.toThrow();
  });
});
