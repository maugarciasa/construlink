import { describe, expect, it } from "vitest";
import { loadPayables } from "@/modules/dashboard/service";
import type { Db } from "@/modules/shared/result";

function stubDb(result: { data: unknown; error: unknown }): Db {
  const chain = { select: () => chain, eq: () => chain, order: () => chain, range: () => chain, then: (resolve: (v: unknown) => unknown) => resolve(result) };
  return { from: () => chain } as unknown as Db;
}

describe("loadPayables", () => {
  it("returns null when the query fails, never an empty summary", async () => {
    expect(await loadPayables(stubDb({ data: null, error: { message: "boom" } }), "w", "2026-10-07")).toBeNull();
  });
  it("summarizes the rows when the query succeeds", async () => {
    const rows = [{ id: "1", description: "Boleto", amount_cents: 500, paid_cents: 0, due_on: "2026-10-01" }];
    expect(await loadPayables(stubDb({ data: rows, error: null }), "w", "2026-10-07")).toMatchObject({ totalCents: 500, count: 1, overdue: [{ id: "1" }] });
  });
});
