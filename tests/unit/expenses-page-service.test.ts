import { describe, expect, it, vi } from "vitest";
import { listExpensesFilteredPage } from "@/modules/expenses/service";
import type { Db } from "@/modules/shared/result";

const workId = "11111111-1111-4111-8111-111111111111";
const categoryId = "22222222-2222-4222-8222-222222222222";
const expense = { id: workId, category_id: categoryId, occurred_on: "2026-10-01", amount_cents: 125, description: "Compra", counterparty: null, paid: false, due_on: null, partial: false, paid_cents: 0, items: [] };
const payload = { expenses: [expense], count: 1051, totalCents: 131375, page: 22 };
function client(data: unknown = payload, error: unknown = null) {
  const rpc = vi.fn().mockResolvedValue({ data, error });
  return { db: { rpc } as unknown as Db, rpc };
}

describe("listExpensesFilteredPage", () => {
  it("uses one session-bound RPC for the bounded page and full filtered aggregates", async () => {
    const { db, rpc } = client();
    expect(await listExpensesFilteredPage(db, workId, { month: "2026-10", categoryId, situation: "a-pagar" }, 999)).toEqual(payload);
    expect(rpc).toHaveBeenCalledExactlyOnceWith("list_expenses_filtered", { p_work_id: workId, p_month: "2026-10", p_category_id: categoryId, p_situation: "a-pagar", p_page: 999, p_product_id: undefined, p_search: undefined });
  });
  it.each([NaN, Infinity, -1, 0])("normalizes invalid requested page %s", async (page) => {
    const { db, rpc } = client({ expenses: [], count: 0, totalCents: 0, page: 1 });
    await listExpensesFilteredPage(db, workId, {}, page);
    expect(rpc).toHaveBeenCalledWith("list_expenses_filtered", expect.objectContaining({ p_page: 1, p_month: undefined, p_category_id: undefined, p_situation: undefined }));
  });
  it("caps huge pages to the RPC integer range for database clamping", async () => {
    const { db, rpc } = client();
    await listExpensesFilteredPage(db, workId, {}, Number.MAX_SAFE_INTEGER);
    expect(rpc).toHaveBeenCalledWith("list_expenses_filtered", expect.objectContaining({ p_page: 2147483647 }));
  });
  it("keeps an honest empty result distinct from failure", async () => {
    const empty = { expenses: [], count: 0, totalCents: 0, page: 1 };
    expect(await listExpensesFilteredPage(client(empty).db, workId, {}, 1)).toEqual(empty);
    expect(await listExpensesFilteredPage(client(null, { message: "unavailable" }).db, workId, {}, 1)).toBeNull();
    expect(await listExpensesFilteredPage(client(payload, { message: "partial failure" }).db, workId, {}, 1)).toBeNull();
  });
  it.each([null, {}, { ...payload, count: null }, { ...payload, totalCents: "125" }, { ...payload, expenses: [{}] }, { ...payload, page: 0 }, { ...payload, totalCents: Number.MAX_SAFE_INTEGER + 1 }, { ...payload, expenses: Array(51).fill(expense) }])("does not turn malformed RPC data into zero/empty: %j", async (data) => {
    expect(await listExpensesFilteredPage(client(data).db, workId, {}, 1)).toBeNull();
  });
});
