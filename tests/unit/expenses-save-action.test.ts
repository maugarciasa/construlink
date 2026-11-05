import { beforeEach, describe, expect, it, vi } from "vitest";

const saveExpense = vi.fn();
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
let signedIn = true;
vi.mock("@/lib/supabase/server", () => ({
  getSession: async () => (signedIn ? { db: {}, userId: "u1" } : undefined),
}));
vi.mock("@/modules/sharing/access", async (importOriginal) => ({ ...(await importOriginal<object>()), getWorkAccess: async () => access }));
let access: { role: string; ownerId: string } | null = { role: "owner", ownerId: "u1" };
vi.mock("@/modules/expenses/receipts", async (importOriginal) => ({ ...(await importOriginal<object>()), countReceipts: async () => 0 }));
vi.mock("@/modules/expenses/service", () => ({ saveExpense: (...args: unknown[]) => saveExpense(...args), findPossibleDuplicate: vi.fn(), isArchivedWork: async () => false, ARCHIVED_WORK_ERROR: "arquivada" }));

import { saveExpenseAction } from "@/modules/expenses/actions";
import { isBlockingError } from "@/modules/expenses/offline-draft";
import { READ_ONLY_ERROR } from "@/modules/sharing/invite";

const ID = "3f1c2b8e-6a4d-4c3b-9e2f-1a2b3c4d5e6f";
const form = (fields: Record<string, string>) => {
  const body = new FormData();
  for (const [key, value] of Object.entries(fields)) body.set(key, value);
  return body;
};
const resend = {
  id: ID,
  workId: "11111111-1111-4111-8111-111111111111",
  categoryId: "22222222-2222-4222-8222-222222222222",
  occurredOn: "2026-10-07",
  amount: "90,00",
  description: "Janela",
  paid: "0",
  dueOn: "2026-11-15",
  installments: "3",
};

describe("saveExpenseAction no reenvio de uma despesa já salva", () => {
  beforeEach(() => saveExpense.mockReset());

  it("devolve o id junto da recusa, para o formulário seguir em edição", async () => {
    saveExpense.mockResolvedValue({ ok: false, error: "Esta compra parcelada já foi salva." });
    expect(await saveExpenseAction({}, form(resend))).toEqual({ error: "Esta compra parcelada já foi salva.", id: ID });
  });

  it("devolve o id quando as fotos são recusadas antes de salvar", async () => {
    const body = form(resend);
    for (let i = 0; i < 6; i++) body.append("receipt", new File([new Uint8Array([1])], `n${i}.jpg`, { type: "image/jpeg" }));
    const result = await saveExpenseAction({}, body);
    expect(result.id).toBe(ID);
    expect(result.error).toBeTruthy();
    expect(saveExpense).not.toHaveBeenCalled();
  });

  it("recusa validação básica imediatamente quando o formulário é inválido", async () => {
    const invalid = { ...resend, amount: "" };
    const result = await saveExpenseAction({}, form(invalid));
    expect(result.error).toBeTruthy();
    expect(result.fieldErrors).toBeDefined();
    expect(saveExpense).not.toHaveBeenCalled();
  });

  it("lançador salva em nome do dono da obra; acompanhante e quem não vê a obra são recusados", async () => {
    saveExpense.mockResolvedValue({ ok: true, data: { id: ID } });
    try {
      access = { role: "launcher", ownerId: "dono" };
      await saveExpenseAction({}, form(resend));
      expect(saveExpense).toHaveBeenCalledWith(expect.anything(), "dono", expect.anything());
      saveExpense.mockClear();
      for (const denied of [{ role: "viewer", ownerId: "dono" }, null]) {
        access = denied;
        expect(await saveExpenseAction({}, form(resend))).toEqual({ error: READ_ONLY_ERROR });
      }
      expect(saveExpense).not.toHaveBeenCalled();
    } finally {
      access = { role: "owner", ownerId: "u1" };
    }
  });

  it("sem sessão devolve o estado que para a fila offline inteira, e não marca o rascunho como falho", async () => {
    signedIn = false;
    try {
      expect(isBlockingError(await saveExpenseAction({}, form(resend)))).toBe(true);
    } finally {
      signedIn = true;
    }
  });
});
