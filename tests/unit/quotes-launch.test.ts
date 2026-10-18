import { describe, expect, it } from "vitest";
import type { Db } from "@/modules/shared/result";
import { launchChosenOffer } from "@/modules/quotes/service";

const input = { workId: "29100000-0000-4000-8000-000000000001", quoteId: "39100000-0000-4000-8000-000000000001", categoryId: "59100000-0000-4000-8000-000000000001", dueOn: "2026-11-10" };
describe("lançamento atômico de cotação", () => {
  it("devolve a despesa da transação sem leituras e escrita separadas", async () => {
    const db = { rpc: async () => ({ data: "expense", error: null }) } as unknown as Db;
    expect(await launchChosenOffer(db, "owner", input)).toEqual({ ok: true, data: { expenseId: "expense" } });
  });
  it.each([
    ["P0002", "Cotação não encontrada."],
    ["P0004", "Escolha uma proposta antes de lançar."],
    ["P0005", "Escolha a categoria"],
    ["P0003", "Esta proposta já foi lançada, mas a despesa dela foi excluída."],
  ])("traduz %s sem expor detalhes internos", async (code, error) => {
    const db = { rpc: async () => ({ data: null, error: { code, message: "private" } }) } as unknown as Db;
    expect(await launchChosenOffer(db, "owner", input)).toEqual({ ok: false, error });
  });
});
