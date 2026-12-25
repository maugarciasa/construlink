import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  session: vi.fn(),
  access: vi.fn(),
  services: {
    saveExpense: vi.fn(), findPossibleDuplicate: vi.fn(), markExpensePaid: vi.fn(), saveCategory: vi.fn(), deleteCategory: vi.fn(), saveBudgetItem: vi.fn(),
    registerPayment: vi.fn(), reversePayment: vi.fn(),
    attachReceipts: vi.fn(), countReceipts: vi.fn(), deleteExpenseWithReceipts: vi.fn(), receiptFilesError: vi.fn(), removeReceipt: vi.fn(),
  },
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ getSession: mocks.session }));
vi.mock("@/modules/sharing/access", async (importOriginal) => ({ ...(await importOriginal<object>()), getWorkAccess: mocks.access }));
vi.mock("@/modules/works/archived", () => ({ ARCHIVED_WORK_ERROR: "arquivada", isArchivedWork: async () => false }));
vi.mock("@/modules/expenses/service", () => mocks.services);
vi.mock("@/modules/expenses/receipts", () => mocks.services);
vi.mock("@/modules/expenses/payments", () => mocks.services);

import {
  deleteCategoryAction,
  deleteExpenseAction,
  markExpensePaidAction,
  registerPaymentAction,
  removeReceiptAction,
  reversePaymentAction,
  saveBudgetItemAction,
  saveCategoryAction,
  saveExpenseAction,
  undoExpensePaidAction,
} from "@/modules/expenses/actions";
import { NOT_SIGNED_IN } from "@/modules/shared/result";
import { READ_ONLY_ERROR } from "@/modules/sharing/invite";

type Action = (prev: Record<string, never>, data: FormData) => Promise<{ error?: string }>;
const WORK = "11111111-1111-4111-8111-111111111111";
const EXPENSE = "22222222-2222-4222-8222-222222222222";
const RECEIPT = "33333333-3333-4333-8333-333333333333";
const PAYMENT = "44444444-4444-4444-8444-444444444444";
const CATEGORY = "55555555-5555-4555-8555-555555555555";
const REQUEST = "66666666-6666-4666-8666-666666666666";

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
};

// Ações de despesa que exigem dono. Cada formulário é válido, para a recusa vir da guarda e não da validação.
const ownerActions: [string, Action, Record<string, string>][] = [
  ["deleteExpense", deleteExpenseAction, { workId: WORK, expenseId: EXPENSE }],
  ["removeReceipt", removeReceiptAction, { workId: WORK, receiptId: RECEIPT }],
  ["markExpensePaid", markExpensePaidAction, { workId: WORK, expenseId: EXPENSE }],
  ["undoExpensePaid", (_prev, data) => undoExpensePaidAction(String(data.get("workId")), String(data.get("expenseId"))), { workId: WORK, expenseId: EXPENSE }],
  ["registerPayment", registerPaymentAction, { workId: WORK, expenseId: EXPENSE, requestKey: REQUEST, amount: "10,00", paidOn: "2026-10-07" }],
  ["reversePayment", reversePaymentAction, { workId: WORK, paymentId: PAYMENT }],
  ["saveCategory", saveCategoryAction, { workId: WORK, name: "Material", kind: "material" }],
  ["deleteCategory", deleteCategoryAction, { workId: WORK, categoryId: CATEGORY }],
  ["saveBudgetItem", saveBudgetItemAction, { workId: WORK, categoryId: CATEGORY, planned: "100,00" }],
];

const expenseFields = { workId: WORK, categoryId: CATEGORY, occurredOn: "2026-10-07", amount: "90,00", description: "Janela", paid: "0", dueOn: "2026-11-15", installments: "1" };

describe("ações de despesa exigem papel pela guarda única", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.session.mockResolvedValue({ db: {}, userId: "user" });
    mocks.access.mockResolvedValue({ role: "owner", ownerId: "user" });
  });

  it.each(ownerActions)("%s sem sessão devolve NOT_SIGNED_IN e não chega ao serviço", async (_name, action, fields) => {
    mocks.session.mockResolvedValue(null);
    expect(await action({}, form(fields))).toEqual(NOT_SIGNED_IN);
    for (const fn of Object.values(mocks.services)) expect(fn).not.toHaveBeenCalled();
  });

  it.each(ownerActions)("%s recusa lançador e acompanhante sem chegar ao serviço", async (_name, action, fields) => {
    for (const role of ["launcher", "viewer"]) {
      mocks.access.mockResolvedValue({ role, ownerId: "dono" });
      expect(await action({}, form(fields))).toEqual({ error: READ_ONLY_ERROR });
    }
    for (const fn of Object.values(mocks.services)) expect(fn).not.toHaveBeenCalled();
  });

  it.each(ownerActions)("%s recusa quem não enxerga a obra", async (_name, action, fields) => {
    mocks.access.mockResolvedValue(null);
    expect(await action({}, form(fields))).toEqual({ error: READ_ONLY_ERROR });
    for (const fn of Object.values(mocks.services)) expect(fn).not.toHaveBeenCalled();
  });

  it("saveExpenseAction recusa acompanhante e quem não vê a obra", async () => {
    for (const denied of [{ role: "viewer", ownerId: "dono" }, null]) {
      mocks.access.mockResolvedValue(denied);
      expect(await saveExpenseAction({}, form(expenseFields))).toEqual({ error: READ_ONLY_ERROR });
    }
    expect(mocks.services.saveExpense).not.toHaveBeenCalled();
  });

  it("saveExpenseAction: lançador que marca 'já paguei' salva a pagar, vencendo na data da compra", async () => {
    mocks.access.mockResolvedValue({ role: "launcher", ownerId: "dono" });
    mocks.services.saveExpense.mockResolvedValue({ ok: true, data: { id: EXPENSE } });
    expect(await saveExpenseAction({}, form({ ...expenseFields, paid: "1", dueOn: "" }))).toEqual({ success: "Despesa salva", id: EXPENSE });
    expect(mocks.services.saveExpense).toHaveBeenCalledWith(expect.anything(), "dono", expect.objectContaining({ paid: false, dueOn: "2026-10-07" }));
  });

  it("saveExpenseAction: o dono continua podendo marcar como paga", async () => {
    mocks.access.mockResolvedValue({ role: "owner", ownerId: "dono" });
    mocks.services.saveExpense.mockResolvedValue({ ok: true, data: { id: EXPENSE } });
    await saveExpenseAction({}, form({ ...expenseFields, paid: "1", dueOn: "" }));
    expect(mocks.services.saveExpense).toHaveBeenCalledWith(expect.anything(), "dono", expect.objectContaining({ paid: true }));
  });

  it("saveExpenseAction aceita o lançador e salva em nome do dono da obra", async () => {
    mocks.access.mockResolvedValue({ role: "launcher", ownerId: "dono" });
    mocks.services.saveExpense.mockResolvedValue({ ok: true, data: { id: EXPENSE } });
    expect(await saveExpenseAction({}, form(expenseFields))).toEqual({ success: "Despesa salva", id: EXPENSE });
    expect(mocks.services.saveExpense).toHaveBeenCalledWith(expect.anything(), "dono", expect.anything());
  });
});
