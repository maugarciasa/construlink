import { beforeEach, expect, it, vi } from "vitest";

const { createClient, missing } = vi.hoisted(() => ({ createClient: vi.fn(), missing: vi.fn(() => { throw new Error("NOT_FOUND"); }) }));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseServerClient: createClient }));
vi.mock("next/navigation", () => ({ notFound: missing }));
import { listMonthTotals, listWorkSpentTotals, loadWorkData } from "@/modules/works/queries";
import type { Db } from "@/modules/shared/result";

it("includes every work/month beyond the API row ceiling", async () => {
  const rows = Array.from({ length: 1200 }, (_, index) => ({ work_id: `work-${index}`, spent_cents: 10000 }));
  const query = {
    order: () => query,
    range: async (from: number, to: number) => ({ data: rows.slice(from, to + 1), error: null }),
    then: (resolve: (value: unknown) => unknown) => Promise.resolve(resolve({ data: rows.slice(0, 1000), error: null })),
  };
  const db = { from: () => ({ select: () => query }) } as unknown as Db;
  const result = await listMonthTotals(db);
  expect(result.error).toBeFalsy();
  expect(result.data?.reduce((sum, row) => sum + (row.spent_cents ?? 0), 0)).toBe(12000000);
});

it("does not expose partial totals if a later page fails", async () => {
  const query = {
    order: () => query,
    range: async (from: number) => from === 0
      ? { data: Array.from({ length: 1000 }, () => ({ work_id: "w", spent_cents: 100 })), error: null }
      : { data: null, error: { message: "unavailable" } },
    then: (resolve: (value: unknown) => unknown) => Promise.resolve(resolve({ data: [{ work_id: "w", spent_cents: 100 }], error: null })),
  };
  const result = await listMonthTotals({ from: () => ({ select: () => query }) } as unknown as Db);
  expect(result.error).toBeTruthy();
  expect(result.data).toBeNull();
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => { resolve = r; });
  return { promise, resolve };
}

const auth = { getClaims: async () => ({ data: { claims: { sub: "other-user" } } }) };

beforeEach(() => vi.clearAllMocks());

it("starts dependent page reads before the work reply and waits for both", async () => {
  const work = deferred<{ data: { id: string; name: string; status: string; owner_id: string } }>();
  const content = deferred<string[]>();
  const workStarted = deferred<void>();
  const contentStarted = deferred<void>();
  const db = { auth, from: () => ({ select: () => ({ eq: () => ({ maybeSingle: () => { workStarted.resolve(); return work.promise; } }) }) }) };
  createClient.mockResolvedValue(db);
  const result = loadWorkData("work", (client) => {
    expect(client).toBe(db);
    contentStarted.resolve();
    return content.promise;
  });
  await Promise.all([workStarted.promise, contentStarted.promise]);
  let complete = false;
  void result.then(() => { complete = true; });
  content.resolve(["category"]);
  await Promise.resolve();
  expect(complete).toBe(false);
  work.resolve({ data: { id: "work", name: "Casa", status: "active", owner_id: "other-user" } });
  expect(await result).toMatchObject({ work: { id: "work" }, data: ["category"] });
  expect(createClient).toHaveBeenCalledTimes(1);
});

it("never returns content for an inaccessible work", async () => {
  createClient.mockResolvedValue({ auth, from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) }) });
  await expect(loadWorkData("foreign", async () => ["must not render"])).rejects.toThrow("NOT_FOUND");
});

it("propagates a failed content read rather than hanging", async () => {
  createClient.mockResolvedValue({ auth, from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { id: "work", owner_id: "other-user" } }) }) }) }) });
  await expect(loadWorkData("work", async () => { throw new Error("network failed"); })).rejects.toThrow("network failed");
});

it("the owner path reads no work_members row (RLS would return every member)", async () => {
  const tables: string[] = [];
  const db = {
    auth,
    from: (table: string) => {
      tables.push(table);
      return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { id: "work", owner_id: "other-user" } }) }) }) };
    },
  };
  createClient.mockResolvedValue(db);
  expect(await loadWorkData("work", async () => null)).toMatchObject({ role: "owner" });
  expect(tables).toEqual(["works"]);
});

it("reads aggregated work totals from list_work_spent_totals RPC", async () => {
  const rpc = vi.fn().mockResolvedValue({ data: [{ work_id: "w1", spent_cents: 4500 }], error: null });
  const res = await listWorkSpentTotals({ rpc } as unknown as Db);
  expect(rpc).toHaveBeenCalledExactlyOnceWith("list_work_spent_totals");
  expect(res).toEqual({ data: [{ work_id: "w1", spent_cents: 4500 }], error: null });

  const failed = await listWorkSpentTotals({ rpc: vi.fn().mockResolvedValue({ data: null, error: { message: "boom" } }) } as unknown as Db);
  expect(failed.data).toBeNull();
  expect(failed.error).toBeInstanceOf(Error);
});
