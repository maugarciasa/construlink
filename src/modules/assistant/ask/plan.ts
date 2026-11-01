import { z } from "zod";
import { isISODate } from "@/lib/dates";

export const TOOLS = [
  "spend_total",
  "spend_by_category",
  "top_counterparties",
  "payables",
  "budget_status",
  "professional_balances",
  "expense_search",
] as const;
export type ToolName = (typeof TOOLS)[number];

export interface ToolCall {
  tool: ToolName;
  from: string | null;
  to: string | null;
  category: string | null;
  text: string | null;
  limit: number;
}

export interface ToolResult {
  title: string;
  columns: string[];
  rows: (string | number)[][];
  truncated: boolean;
}

const nullableText = { type: ["string", "null"] } as const;

export const planJsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["tool", "from", "to", "category", "text", "limit"],
  properties: {
    tool: {
      type: "string",
      enum: [...TOOLS, "none"],
      description:
        "spend_total: total gasto (opcional por período/categoria); spend_by_category: gasto por categoria no período; top_counterparties: fornecedores com maior gasto; payables: contas a pagar e vencidas; budget_status: previsto x gasto por categoria; professional_balances: saldo dos profissionais; expense_search: procurar despesas por texto; none: a pergunta não é sobre os gastos desta obra",
    },
    from: { ...nullableText, description: "Início do período YYYY-MM-DD, ou null" },
    to: { ...nullableText, description: "Fim do período YYYY-MM-DD (inclusive), ou null" },
    category: { ...nullableText, description: "Nome de categoria citado na pergunta, ou null" },
    text: { ...nullableText, description: "Palavra a procurar na descrição ou no fornecedor (só expense_search), ou null" },
    limit: { type: ["integer", "null"], description: "Quantas linhas mostrar, ou null" },
  },
} as const;

const raw = z.object({
  tool: z.string(),
  from: z.string().nullable(),
  to: z.string().nullable(),
  category: z.string().nullable(),
  text: z.string().nullable(),
  limit: z.number().nullable(),
});

const clip = (v: string | null) => (v?.trim().slice(0, 80) || null);
const date = (v: string | null) => (v && isISODate(v) ? v : null);

/** null = não responder com consulta: ferramenta fora do catálogo, "none", JSON ruim ou pesquisa sem texto. */
export function parsePlan(outputText: string, _today?: string): ToolCall | null {
  void _today;
  const cleaned = outputText.trim().replace(/^```(?:json)?\n?/, "").replace(/\n?```$/, "").trim();
  let json: unknown;
  try {
    json = JSON.parse(cleaned);
  } catch {
    return null;
  }
  const parsed = raw.safeParse(json);
  if (!parsed.success) return null;
  const p = parsed.data;
  if (!(TOOLS as readonly string[]).includes(p.tool)) return null;
  let from = date(p.from);
  let to = date(p.to);
  if (from && to && from > to) [from, to] = [to, from];
  const text = clip(p.text);
  if (p.tool === "expense_search" && !text) return null;
  const defaultLimit = p.tool === "expense_search" ? 10 : 5;
  const limit = Math.min(20, Math.max(1, Math.trunc(p.limit ?? defaultLimit)));
  return { tool: p.tool as ToolName, from, to, category: clip(p.category), text, limit };
}
