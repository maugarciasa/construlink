import { describe, expect, it, vi } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MobileBottomBar } from "@/components/layout/mobile-bottom-bar";

let currentPath = "/obras/obra-123/despesas";

vi.mock("next/navigation", () => ({
  usePathname: () => currentPath,
}));

describe("MobileBottomBar", () => {
  it("renders the work bar: summary, expenses, new expense, budget, more", () => {
    currentPath = "/obras/obra-123/despesas";
    const html = renderToStaticMarkup(React.createElement(MobileBottomBar, {}));

    expect(html).toContain('aria-label="Navegação inferior móvel"');
    expect(html).toContain('href="/obras/obra-123"');
    expect(html).toContain("Resumo");
    expect(html).toContain('href="/obras/obra-123/despesas"');
    expect(html).toContain("Despesas");
    expect(html).toContain('href="/obras/obra-123/despesas/nova"');
    expect(html).toContain("Nova despesa");
    expect(html).toContain('href="/obras/obra-123/orcamento"');
    expect(html).toContain("Orçamento");
    expect(html).toContain("Mais");
    expect(html).not.toContain('aria-controls="mobile-navigation-dialog"');
  });

  it("marks the expenses tab current on the list but not on the new-expense page", () => {
    currentPath = "/obras/obra-123/despesas";
    expect(renderToStaticMarkup(React.createElement(MobileBottomBar, {}))).toContain('aria-current="page"');
    currentPath = "/obras/obra-123/despesas/nova";
    expect(renderToStaticMarkup(React.createElement(MobileBottomBar, {}))).not.toContain('aria-current="page"');
  });

  it("hides the new-expense FAB on a shared (read-only) work", () => {
    currentPath = "/obras/obra-123/despesas";
    const html = renderToStaticMarkup(React.createElement(MobileBottomBar, { readOnlyWorkIds: ["obra-123"] }));
    expect(html).not.toContain("/despesas/nova");
    expect(html).not.toContain("Nova despesa");
    expect(html).toContain('href="/obras/obra-123/despesas"');
    expect(html).toContain('href="/obras/obra-123/orcamento"');
    expect(html).toContain("Mais");
  });

  it("hides the new-expense FAB on an archived work", () => {
    currentPath = "/obras/obra-123";
    const html = renderToStaticMarkup(React.createElement(MobileBottomBar, { archivedWorkIds: ["obra-123"] }));
    expect(html).not.toContain("/despesas/nova");
    expect(html).not.toContain("Nova despesa");
    expect(html).toContain('href="/obras/obra-123/despesas"');
    expect(html).toContain('href="/obras/obra-123/orcamento"');
  });

  it("keeps the new-expense FAB but drops the budget tab for a launcher", () => {
    currentPath = "/obras/obra-123/despesas";
    const html = renderToStaticMarkup(React.createElement(MobileBottomBar, { launcherWorkIds: ["obra-123"] }));
    expect(html).toContain('href="/obras/obra-123/despesas/nova"');
    expect(html).toContain('href="/obras/obra-123/despesas"');
    expect(html).not.toContain("/orcamento");
    expect(html).not.toContain("Orçamento");
  });

  it("renders the works link and navigation menu outside a work", () => {
    currentPath = "/obras";
    const html = renderToStaticMarkup(React.createElement(MobileBottomBar, { works: [] }));
    expect(html).toContain('href="/obras"');
    expect(html).toContain("Obras");
    expect(html).not.toContain("/obras/nova");
    expect(html).not.toContain("/configuracoes");
  });
});
