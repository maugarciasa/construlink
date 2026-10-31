import { describe, expect, it } from "vitest";
import { parsePlan } from "@/modules/assistant/ask/plan";

const today = "2026-10-10";
const out = (o: object) => JSON.stringify({ tool: "spend_total", from: null, to: null, category: null, text: null, limit: null, ...o });

describe("parsePlan", () => {
  it("aceita ferramenta do catálogo e normaliza o limite", () => {
    expect(parsePlan(out({ tool: "top_counterparties", limit: null }), today)).toMatchObject({ tool: "top_counterparties", limit: 5 });
    expect(parsePlan(out({ tool: "expense_search", text: "elétrica", limit: 5000 }), today)).toMatchObject({ limit: 20 });
    expect(parsePlan(out({ tool: "expense_search", text: "elétrica", limit: 0 }), today)).toMatchObject({ limit: 1 });
  });
  it("recusa ferramenta inexistente, none e JSON inválido", () => {
    expect(parsePlan(out({ tool: "drop_table" }), today)).toBeNull();
    expect(parsePlan(out({ tool: "none" }), today)).toBeNull();
    expect(parsePlan("isto não é json", today)).toBeNull();
    expect(parsePlan("```json\n" + out({ tool: "payables" }) + "\n```", today)).toMatchObject({ tool: "payables" });
  });
  it("descarta datas inválidas e inverte intervalo trocado", () => {
    expect(parsePlan(out({ from: "2026-13-40" }), today)).toMatchObject({ from: null });
    expect(parsePlan(out({ from: "2026-10-31", to: "2026-10-01" }), today)).toMatchObject({ from: "2026-10-01", to: "2026-10-31" });
  });
  it("expense_search sem texto não é uma pesquisa válida", () => {
    expect(parsePlan(out({ tool: "expense_search", text: "  " }), today)).toBeNull();
  });
  it("limita o tamanho do texto e da categoria", () => {
    const call = parsePlan(out({ tool: "expense_search", text: "x".repeat(500), category: "y".repeat(500) }), today);
    expect(call?.text?.length).toBe(80);
    expect(call?.category?.length).toBe(80);
  });
});
