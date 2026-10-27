import { describe, expect, it, vi } from "vitest";
import { saveCategory } from "@/modules/expenses/service";
import type { Db } from "@/modules/shared/result";

const WORK = "8f14e45f-ceea-4e7a-9a3b-1c2d3e4f5a6b";

function chain(result: unknown) {
  const c: Record<string, unknown> = {};
  for (const m of ["select", "eq", "order", "limit"]) c[m] = () => c;
  c.then = (res: (v: unknown) => unknown) => res(result);
  return c;
}

function db(count: number) {
  const insert = vi.fn(() => ({ select: () => ({ single: () => Promise.resolve({ data: { id: "new" }, error: null }) }) }));
  const from = vi.fn(() => ({ ...chain({ count, error: null, data: [] }), insert }));
  return { db: { from } as unknown as Db, insert };
}

describe("saveCategory: limite por obra", () => {
  it("recusa a 201ª categoria e não insere", async () => {
    const { db: d, insert } = db(200);
    expect(await saveCategory(d, "u", { workId: WORK, name: "X", kind: "other" })).toEqual({ ok: false, error: "Limite de 200 categorias por obra." });
    expect(insert).not.toHaveBeenCalled();
  });
  it("com 199 categorias segue para o insert", async () => {
    const { db: d, insert } = db(199);
    expect(await saveCategory(d, "u", { workId: WORK, name: "X", kind: "other" })).toEqual({ ok: true, data: { id: "new" } });
    expect(insert).toHaveBeenCalled();
  });
});
