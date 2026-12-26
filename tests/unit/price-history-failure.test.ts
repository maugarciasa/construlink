import { describe, expect, it } from "vitest";
import { dateISO } from "@/lib/format";
import { loadQuoteComparisonRecords, searchWorkPriceSummary } from "@/modules/quotes/service";
import type { Db } from "@/modules/shared/result";

const failure = { data: null, error: { message: "timeout" } };
const query: unknown = new Proxy({}, {
  get: (_target, key) => (key === "then" ? (resolve: (value: unknown) => void) => resolve(failure) : () => query),
});
const db = { from: () => query } as unknown as Db;

describe("histórico de preços", () => {
  it("falha de leitura não vira histórico vazio", async () => {
    expect(await searchWorkPriceSummary(db, "obra", "cimento")).toBeNull();
    const quote = { item: "cimento", offers: [] } as unknown as Parameters<typeof loadQuoteComparisonRecords>[2][number];
    expect(await loadQuoteComparisonRecords(db, "obra", [quote])).toBeNull();
  });

  it("proposta anotada depois das 21h fica no dia de Brasília", () => {
    expect(dateISO(new Date("2026-12-27T01:30:00Z"))).toBe("2026-12-26");
  });
});
