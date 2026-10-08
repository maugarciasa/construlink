import { describe, expect, it } from "vitest";
import { PAGE_SIZE, readAllPages } from "@/modules/shared/pagination";

/** Simula uma tabela de `total` linhas servida por páginas de `PAGE_SIZE`. */
function fakeTable(total: number, failAt?: number) {
  const calls: [number, number][] = [];
  const read = async (from: number, to: number) => {
    calls.push([from, to]);
    if (failAt !== undefined && from === failAt) return { data: null, error: new Error("boom") };
    const data = Array.from({ length: Math.max(0, Math.min(to, total - 1) - from + 1) }, (_, i) => from + i);
    return { data, error: null };
  };
  return { read, calls };
}

describe("readAllPages", () => {
  it("junta todas as páginas até a última, que vem incompleta", async () => {
    const table = fakeTable(PAGE_SIZE * 2 + 5);
    const rows = await readAllPages(table.read);
    expect(rows).toHaveLength(PAGE_SIZE * 2 + 5);
    expect(table.calls).toEqual([[0, PAGE_SIZE - 1], [PAGE_SIZE, PAGE_SIZE * 2 - 1], [PAGE_SIZE * 2, PAGE_SIZE * 3 - 1]]);
  });

  it("uma página cheia exata ainda pede a seguinte e para na vazia", async () => {
    const table = fakeTable(PAGE_SIZE);
    expect(await readAllPages(table.read)).toHaveLength(PAGE_SIZE);
    expect(table.calls).toHaveLength(2);
  });

  it("tabela vazia devolve lista vazia, não nulo", async () => {
    expect(await readAllPages(fakeTable(0).read)).toEqual([]);
  });

  it("falha em qualquer página devolve null, nunca um corte silencioso", async () => {
    expect(await readAllPages(fakeTable(PAGE_SIZE * 3, PAGE_SIZE).read)).toBeNull();
  });
});
