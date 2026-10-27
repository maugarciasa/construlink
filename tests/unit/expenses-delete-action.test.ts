import { beforeEach, describe, expect, it, vi } from "vitest";

const { deleteWithReceipts, redirect } = vi.hoisted(() => ({ deleteWithReceipts: vi.fn(), redirect: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect }));
vi.mock("@/lib/supabase/server", () => ({ getSession: async () => ({ db: {}, userId: "owner" }) }));
vi.mock("@/modules/sharing/access", async (importOriginal) => ({ ...(await importOriginal<object>()), getWorkAccess: async () => ({ role: "owner", ownerId: "owner" }) }));
vi.mock("@/modules/expenses/receipts", () => ({ deleteExpenseWithReceipts: deleteWithReceipts }));

import { deleteExpenseAction } from "@/modules/expenses/actions";

const WORK = "11111111-1111-4111-8111-111111111111";
const EXPENSE = "22222222-2222-4222-8222-222222222222";

describe("expense deletion with receipts", () => {
  beforeEach(() => vi.clearAllMocks());
  const form = (expenseId = EXPENSE) => {
    const data = new FormData();
    data.set("workId", WORK);
    data.set("expenseId", expenseId);
    return data;
  };
  it("rejects a malformed id before touching the database", async () => {
    expect(await deleteExpenseAction({}, form("expense"))).toEqual({ error: "Despesa inválida." });
    expect(deleteWithReceipts).not.toHaveBeenCalled();
  });
  it("does not redirect when the delete fails", async () => {
    deleteWithReceipts.mockResolvedValue({ ok: false, error: "Não foi possível salvar. Tente de novo." });
    expect(await deleteExpenseAction({}, form())).toEqual({ error: "Não foi possível salvar. Tente de novo." });
    expect(redirect).not.toHaveBeenCalled();
  });
  it("deletes and redirects", async () => {
    deleteWithReceipts.mockResolvedValue({ ok: true });
    await deleteExpenseAction({}, form());
    expect(deleteWithReceipts).toHaveBeenCalledWith(expect.anything(), EXPENSE);
    expect(redirect).toHaveBeenCalledWith(`/obras/${WORK}/despesas`);
  });
});
