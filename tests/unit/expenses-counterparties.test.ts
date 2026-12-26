import { expect, it } from "vitest";
import { listCounterparties, listRecentCounterparties } from "@/modules/expenses/service";
import type { Db } from "@/modules/shared/result";

function database(names: string[], failPage?: number) {
  const distinct = [...new Set(names)].sort();
  const calls: { table: string; from: number; to: number }[] = [];
  let transferred = 0;
  const db = {
    from(table: string) {
      const query = {
        select: () => query,
        eq: () => query,
        not: () => query,
        order: () => query,
        range: async (from: number, to: number) => {
          calls.push({ table, from, to });
          if (from === failPage) return { data: null, error: new Error("read failed") };
          const source = table === "work_counterparties" ? distinct : names;
          const data = source.slice(from, to + 1).map((counterparty, i) => ({ id: String(from + i), counterparty }));
          transferred += data.length;
          return { data, error: null };
        },
      };
      return query;
    },
  } as unknown as Db;
  return { db, calls, transferred: () => transferred };
}

it("transfers one suggestion rather than 2500 duplicate expenses", async () => {
  const fake = database(Array(2500).fill("Fornecedor único"));
  expect(await listCounterparties(fake.db, "work")).toEqual(["Fornecedor único"]);
  expect(fake.transferred()).toBe(1);
  expect(fake.calls).toEqual([{ table: "work_counterparties", from: 0, to: 999 }]);
});

it("keeps suggestions beyond the first 1000 distinct names", async () => {
  const names = Array.from({ length: 1001 }, (_, i) => `Fornecedor ${String(i).padStart(4, "0")}`);
  const fake = database(names);
  const result = await listCounterparties(fake.db, "work");
  expect(result).toHaveLength(1001);
  expect(result[0]).toBe("Fornecedor 0000");
  expect(result[1000]).toBe("Fornecedor 1000");
});

it("preserves exact spelling and sorts names using Portuguese locale", async () => {
  const fake = database(["Zebra", "Água", " agua", "agua", "Água"]);
  expect(await listCounterparties(fake.db, "work")).toEqual([" agua", "agua", "Água", "Zebra"]);
});

it("returns no partial suggestions when a later page fails", async () => {
  const fake = database(Array.from({ length: 1001 }, (_, i) => `Nome ${i}`), 1000);
  expect(await listCounterparties(fake.db, "work")).toEqual([]);
});

it("accepts an empty history", async () => {
  expect(await listCounterparties(database([]).db, "work")).toEqual([]);
});

it("atalhos de fornecedor: último lançado primeiro, sem repetir e no máximo cinco", async () => {
  const launched = ["Zebra", "Ana", "Zebra", null, "Bia", "Caio", "Davi", "Edu", "Fabi"];
  const query = {
    select: () => query, eq: () => query, not: () => query, order: () => query,
    limit: async () => ({ data: launched.map((counterparty) => ({ counterparty })), error: null }),
  };
  expect(await listRecentCounterparties({ from: () => query } as unknown as Db, "work")).toEqual(["Zebra", "Ana", "Bia", "Caio", "Davi"]);
});
