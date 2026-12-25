import { readAllPages } from "@/modules/shared/pagination";
import type { Db } from "@/modules/shared/result";
import { loadPayables } from "@/modules/dashboard/service";
import { listProfessionals } from "@/modules/professionals/service";
import type { ToolCall, ToolResult } from "./plan";

const MAX_ROWS = 20;
const fold = (v: string) => v.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();

interface Row {
  category_id: string;
  amount_cents: number;
  occurred_on: string;
  description: string;
  counterparty: string | null;
  paid: boolean;
  paid_cents?: number | null;
  due_on: string | null;
}

async function loadExpenses(db: Db, workId: string, call: ToolCall) {
  return readAllPages<Row>((from, to) => {
    let q = db
      .from("expenses")
      .select("category_id, amount_cents, occurred_on, description, counterparty, paid, paid_cents, due_on")
      .eq("work_id", workId);
    if (call.from) q = q.gte("occurred_on", call.from);
    if (call.to) q = q.lte("occurred_on", call.to);
    return q.order("id").range(from, to);
  });
}

async function categoryNames(db: Db, workId: string) {
  const res = await db.from("categories").select("id, name").eq("work_id", workId);
  return res.error || !res.data ? null : new Map(res.data.map((c) => [c.id, c.name]));
}

const reais = (cents: number) => Math.round(cents) / 100;
const period = (c: ToolCall) => (c.from || c.to ? ` (${c.from ?? "início"} a ${c.to ?? "hoje"})` : "");

export async function runTool(db: Db, workId: string, call: ToolCall, today: string): Promise<ToolResult | null> {
  const cut = <T,>(rows: T[]) => ({
    rows: rows.slice(0, Math.min(call.limit, MAX_ROWS)),
    truncated: rows.length > Math.min(call.limit, MAX_ROWS),
  });

  switch (call.tool) {
    case "payables": {
      const p = await loadPayables(db, workId, today);
      if (!p) return null;
      return {
        title: "Contas a pagar",
        columns: ["Total a pagar (R$)", "Quantidade", "Vencidas"],
        rows: [[reais(p.totalCents), p.count, p.overdue.length]],
        truncated: false,
      };
    }
    case "professional_balances": {
      const r = await listProfessionals(db, workId);
      if (!r.ok) return null;
      const { rows, truncated } = cut(r.data);
      return {
        title: "Profissionais",
        columns: ["Nome", "Pago (R$)", "A pagar (R$)", "Combinado (R$)", "Saldo (R$)"],
        rows: rows.map((p) => [
          p.name,
          reais(p.paidCents),
          reais(p.dueCents),
          p.agreement ? reais(p.agreement.agreedCents) : "-",
          p.balanceCents === null ? "-" : reais(p.balanceCents),
        ]),
        truncated,
      };
    }
    case "budget_status": {
      const res = await db.from("work_category_totals").select("name, planned_cents, spent_cents").eq("work_id", workId).order("position");
      if (res.error || !res.data) return null;
      const { rows, truncated } = cut(res.data);
      return {
        title: "Previsto x gasto por categoria",
        columns: ["Categoria", "Previsto (R$)", "Gasto (R$)"],
        rows: rows.map((c) => [c.name ?? "", reais(c.planned_cents ?? 0), reais(c.spent_cents ?? 0)]),
        truncated,
      };
    }
    default:
      break;
  }

  const [expenses, names] = await Promise.all([loadExpenses(db, workId, call), categoryNames(db, workId)]);
  if (!expenses || !names) return null;
  const wantedCategory = call.category ? fold(call.category) : null;
  const filtered = expenses.filter((e) => !wantedCategory || fold(names.get(e.category_id) ?? "").includes(wantedCategory));

  if (call.tool === "spend_total") {
    const total = filtered.reduce((s, e) => s + e.amount_cents, 0);
    const paid = filtered.reduce((s, e) => s + (typeof e.paid_cents === "number" ? e.paid_cents : e.paid ? e.amount_cents : 0), 0);
    return {
      title: `Gasto total${period(call)}${call.category ? ` em "${call.category}"` : ""}`,
      columns: ["Total (R$)", "Pago (R$)", "A pagar (R$)", "Despesas"],
      rows: [[reais(total), reais(paid), reais(total - paid), filtered.length]],
      truncated: false,
    };
  }

  if (call.tool === "spend_by_category" || call.tool === "top_counterparties") {
    const key = (e: Row) => (call.tool === "spend_by_category" ? names.get(e.category_id) ?? "?" : e.counterparty?.trim() || "(sem fornecedor)");
    const sums = new Map<string, number>();
    for (const e of filtered) sums.set(key(e), (sums.get(key(e)) ?? 0) + e.amount_cents);
    const sorted = [...sums].sort((a, b) => b[1] - a[1]);
    const { rows, truncated } = cut(sorted);
    return {
      title: `${call.tool === "spend_by_category" ? "Gasto por categoria" : "Maiores fornecedores"}${period(call)}`,
      columns: [call.tool === "spend_by_category" ? "Categoria" : "Fornecedor", "Total (R$)"],
      rows: rows.map(([k, v]) => [k, reais(v)]),
      truncated,
    };
  }

  // expense_search: texto já limitado a 80 letras por parsePlan; comparação em memória (sem montar filtro SQL com texto do modelo).
  const needle = fold(call.text ?? "");
  const hits = filtered.filter((e) => fold(`${e.description} ${e.counterparty ?? ""}`).includes(needle)).sort((a, b) => b.occurred_on.localeCompare(a.occurred_on));
  const { rows, truncated } = cut(hits);
  return {
    title: `Despesas com "${call.text}"${period(call)}`,
    columns: ["Data", "Descrição", "Fornecedor", "Valor (R$)", "Situação"],
    rows: rows.map((e) => [
      e.occurred_on,
      e.description,
      e.counterparty ?? "-",
      reais(e.amount_cents),
      e.paid ? "Paga" : `A pagar${e.due_on ? ` (vence ${e.due_on})` : ""}`,
    ]),
    truncated,
  };
}
