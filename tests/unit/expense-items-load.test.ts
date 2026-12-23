import { describe, expect, it, vi } from "vitest";
import { listExpenseItems } from "@/modules/expenses/service";

vi.mock("server-only", () => ({}));

function dbReturning(result: { data: unknown; error: unknown }) {
  const query = { select: () => query, eq: () => query, order: async () => result };
  return { from: () => query } as unknown as Parameters<typeof listExpenseItems>[0];
}

describe("listExpenseItems", () => {
  it("separa leitura que falhou de despesa sem produtos", async () => {
    expect(await listExpenseItems(dbReturning({ data: null, error: { message: "timeout" } }), "w", "e")).toBeNull();
    expect(await listExpenseItems(dbReturning({ data: [], error: null }), "w", "e")).toEqual([]);
  });
});
