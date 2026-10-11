import { expect, it } from "vitest";
import { loadReportData } from "@/modules/reports/service";
import type { Db } from "@/modules/shared/result";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => { resolve = r; });
  return { promise, resolve };
}
type Reply = { data: unknown[] | null; error: unknown };
function database(blocked: string, response: Reply = { data: [], error: null }) {
  const pending = deferred<Reply>();
  const started: string[] = [];
  const db = { from(table: string) {
    const query = {
      select: () => query, eq: () => query, order: () => query, gte: () => query, lt: () => query,
      maybeSingle: async () => ({ data: { name: "Casa" }, error: null }),
      range: () => {
        started.push(table);
        return table === blocked ? pending.promise : Promise.resolve(response);
      },
    };
    return query;
  } } as unknown as Db;
  return { db, started, pending };
}

it.each(["work_category_totals", "expenses"])("starts independent queries while %s is pending", async (blocked) => {
  const fake = database(blocked);
  let completed = false;
  const loading = loadReportData(fake.db, "work", {}).finally(() => { completed = true; });
  try {
    await new Promise(setImmediate);
    expect(fake.started).toContain("work_category_totals");
    expect(fake.started).toContain("expenses");
    expect(completed).toBe(false);
  } finally {
    fake.pending.resolve({ data: [], error: null });
    await loading;
  }
});

it("propagates a network rejection without a partial report", async () => {
  const fake = database("work_category_totals");
  const rejected = fake.db.from.bind(fake.db);
  const db = { from(table: string) {
    if (table === "expenses") {
      const query = { select: () => query, eq: () => query, order: () => query, range: () => Promise.reject(new Error("offline")) };
      return query;
    }
    return rejected(table as "work_category_totals");
  } } as unknown as Db;
  const loading = loadReportData(db, "work", {});
  const result = expect(loading).rejects.toThrow("offline");
  fake.pending.resolve({ data: [], error: null });
  await result;
});

it("keeps the categories error when expenses also exceed the limit", async () => {
  const fake = database("work_category_totals", { data: [{ description: "expense" }], error: null });
  const loading = loadReportData(fake.db, "work", {}, 0);
  fake.pending.resolve({ data: null, error: { message: "failed" } });
  expect(await loading).toEqual({ ok: false, error: "Não foi possível salvar. Tente de novo." });
});

it("returns no partial report if a later expenses page fails", async () => {
  let pages = 0;
  const db = { from(table: string) {
    const query = {
      select: () => query, eq: () => query, order: () => query,
      maybeSingle: async () => ({ data: { name: "Casa" }, error: null }),
      range: async () => table === "expenses"
        ? ++pages === 1 ? { data: Array.from({ length: 1000 }, () => ({ description: "expense" })), error: null } : { data: null, error: { message: "failed" } }
        : { data: [], error: null },
    };
    return query;
  } } as unknown as Db;
  expect(await loadReportData(db, "work", {})).toEqual({ ok: false, error: "Não foi possível salvar. Tente de novo." });
  expect(pages).toBe(2);
});

it.each(["work_category_totals", "expenses"])("returns no partial report on %s failure", async (blocked) => {
  const fake = database(blocked);
  const loading = loadReportData(fake.db, "work", {});
  fake.pending.resolve({ data: null, error: { message: "failed" } });
  expect(await loading).toEqual({ ok: false, error: "Não foi possível salvar. Tente de novo." });
});

it("does not query report content for an inaccessible work", async () => {
  const tables: string[] = [];
  const db = { from(table: string) {
    tables.push(table);
    const query = { select: () => query, eq: () => query, maybeSingle: async () => ({ data: null, error: null }) };
    return query;
  } } as unknown as Db;
  expect(await loadReportData(db, "foreign", {})).toMatchObject({ ok: false, notFound: true });
  expect(tables).toEqual(["works"]);
});
