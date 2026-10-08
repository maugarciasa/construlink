import { beforeEach, describe, expect, it, vi } from "vitest";

const { cleanup, deleteExpense, redirect } = vi.hoisted(() => ({ cleanup: vi.fn(), deleteExpense: vi.fn(), redirect: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect }));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseServerClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: "owner" } } }) } }) }));
vi.mock("@/modules/sharing/service", () => ({ isReadOnlyWork: async () => false }));
vi.mock("@/modules/expenses/receipts", () => ({ removeReceiptObjects: cleanup }));
vi.mock("@/modules/expenses/service", () => ({ deleteExpense }));

import { deleteExpenseAction } from "@/modules/expenses/actions";

describe("expense deletion with receipts", () => {
  beforeEach(() => vi.clearAllMocks());
  const form = () => {
    const data = new FormData();
    data.set("workId", "work");
    data.set("expenseId", "expense");
    return data;
  };
  it("does not delete or redirect when Storage cleanup fails", async () => {
    cleanup.mockResolvedValue({ ok: false, error: "Unavailable" });
    expect(await deleteExpenseAction({}, form())).toEqual({ error: "Não foi possível remover as notas. Tente de novo." });
    expect(deleteExpense).not.toHaveBeenCalled();
    expect(redirect).not.toHaveBeenCalled();
  });
  it("deletes and redirects after Storage cleanup succeeds", async () => {
    cleanup.mockResolvedValue({ ok: true });
    deleteExpense.mockResolvedValue({ ok: true });
    await deleteExpenseAction({}, form());
    expect(deleteExpense).toHaveBeenCalledWith(expect.anything(), "expense");
    expect(redirect).toHaveBeenCalledWith("/obras/work/despesas");
  });
});
