import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ role: "owner", failed: true }));
vi.mock("@/modules/works/queries", () => ({ loadWorkData: async () => ({
  work: { id: "work", name: "Obra teste", status: "active" }, role: state.role,
  data: [{ data: { id: "expense", category_id: "category", amount_cents: 1500, occurred_on: "2026-10-10", description: "Cimento", paid: true } }, { data: [] }, [], { items: [], failed: state.failed }, null, [], []],
}) }));
vi.mock("@/modules/expenses/expense-form", () => ({ ExpenseForm: () => React.createElement("form", { "aria-label": "Editar despesa" }) }));
vi.mock("@/modules/expenses/receipts", () => ({ listReceipts: vi.fn() }));
vi.mock("@/modules/expenses/service", () => ({ listCounterparties: vi.fn() }));
import ExpensePage from "../../src/app/(private)/obras/[workId]/despesas/[expenseId]/page";

describe("expense receipt read errors", () => {
  it.each(["owner", "launcher", "viewer"])("shows an alert for %s without hiding the expense", async (role) => {
    state.role = role;
    state.failed = true;
    const html = renderToStaticMarkup(await ExpensePage({ params: Promise.resolve({ workId: "work", expenseId: "expense" }), searchParams: Promise.resolve({}) }));
    expect(html).toContain('role="alert"');
    expect(html).toContain("Não foi possível carregar as notas");
    // todos abrem em leitura; só o dono edita uma despesa já paga
    expect(html).toContain("Cimento");
    expect(html).not.toContain("Editar despesa");
    expect(html.includes("?editar=1")).toBe(role === "owner");
  });

  it.each([["owner", true], ["launcher", false], ["viewer", false]])("?editar=1 opens the form only for who can edit (%s)", async (role, canEdit) => {
    state.role = role as string;
    state.failed = false;
    const html = renderToStaticMarkup(await ExpensePage({ params: Promise.resolve({ workId: "work", expenseId: "expense" }), searchParams: Promise.resolve({ editar: "1" }) }));
    expect(html.includes('aria-label="Editar despesa"')).toBe(canEdit);
  });

  it("shows no error for a successful empty receipt list", async () => {
    state.role = "owner";
    state.failed = false;
    const html = renderToStaticMarkup(await ExpensePage({ params: Promise.resolve({ workId: "work", expenseId: "expense" }), searchParams: Promise.resolve({}) }));
    expect(html).not.toContain('role="alert"');
  });
});
