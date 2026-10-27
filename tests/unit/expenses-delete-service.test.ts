import { describe, expect, it, vi } from "vitest";
import { deleteExpense } from "@/modules/expenses/service";
import type { Db } from "@/modules/shared/result";

const chain = (result: unknown) => {
  const c: Record<string, unknown> = {};
  for (const m of ["select", "eq", "not", "delete"]) c[m] = () => c;
  c.then = (res: (v: unknown) => unknown) => res(result);
  return c;
};

function db(measurement: unknown, expense: unknown) {
  const del = vi.fn(() => chain(expense));
  const from = vi.fn((table: string) => (table === "work_measurements" ? chain(measurement) : { delete: del }));
  return { db: { from } as unknown as Db, del };
}

describe("deleteExpense com medição", () => {
  it("recusa e não apaga quando há medição liberada vinculada", async () => {
    const { db: d, del } = db({ count: 1, error: null }, { data: [{ id: "e" }], error: null });
    expect(await deleteExpense(d, "e")).toEqual({ ok: false, error: "Esta despesa é o pagamento de uma medição liberada e não pode ser excluída." });
    expect(del).not.toHaveBeenCalled();
  });
  it("apaga quando não há vínculo", async () => {
    const { db: d } = db({ count: 0, error: null }, { data: [{ id: "e" }], error: null });
    expect(await deleteExpense(d, "e")).toEqual({ ok: true, data: undefined });
  });
  it("erro na checagem vira erro genérico sem apagar", async () => {
    const { db: d, del } = db({ count: null, error: { message: "x" } }, { data: [{ id: "e" }], error: null });
    expect((await deleteExpense(d, "e")).ok).toBe(false);
    expect(del).not.toHaveBeenCalled();
  });
});
