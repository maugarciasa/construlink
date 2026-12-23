import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ role: "owner", failed: true }));
vi.mock("@/modules/works/queries", () => ({ loadWorkData: async () => ({
  work: { id: "work", name: "Obra teste" }, role: state.role,
  data: [{ data: { id: "expense", category_id: "category", amount_cents: 1500, occurred_on: "2026-10-10", description: "Cimento", paid: true } }, { data: [] }, [], { items: [], failed: state.failed }, null, [], []],
}) }));
vi.mock("@/modules/expenses/expense-form", () => ({ ExpenseForm: () => React.createElement("form", { "aria-label": "Editar despesa" }) }));
vi.mock("@/modules/expenses/receipts", () => ({ listReceipts: vi.fn() }));
vi.mock("@/modules/expenses/service", () => ({ listCounterparties: vi.fn() }));
import EditExpensePage from "../../src/app/(private)/obras/[workId]/despesas/[expenseId]/page";

describe("expense receipt read errors", () => {
  it.each(["owner", "launcher", "viewer"])("shows an alert for %s without hiding the expense", async (role) => {
    state.role = role;
    state.failed = true;
    const html = renderToStaticMarkup(await EditExpensePage({ params: Promise.resolve({ workId: "work", expenseId: "expense" }), searchParams: Promise.resolve({}) }));
    expect(html).toContain('role="alert"');
    expect(html).toContain("Não foi possível carregar as notas");
    // lançador vê a despesa paga em leitura (o dono já pagou); o alerta de notas aparece nos dois casos
    expect(html).toContain(role === "owner" ? "Editar despesa" : "Cimento");
  });

  it("shows no error for a successful empty receipt list", async () => {
    state.role = "owner";
    state.failed = false;
    const html = renderToStaticMarkup(await EditExpensePage({ params: Promise.resolve({ workId: "work", expenseId: "expense" }), searchParams: Promise.resolve({}) }));
    expect(html).not.toContain('role="alert"');
  });
});
