import { describe, expect, it, vi } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MobileBottomBar } from "@/components/layout/mobile-bottom-bar";

let currentPath = "/obras/obra-123/financeiro";

vi.mock("next/navigation", () => ({
  usePathname: () => currentPath,
}));

describe("MobileBottomBar", () => {
  it("renders contextual work bottom navigation with 5 actions", () => {
    currentPath = "/obras/obra-123/financeiro";
    const works = [{ id: "obra-123", name: "Casa Alphaville" }];
    const html = renderToStaticMarkup(
      React.createElement(MobileBottomBar, {
        works,
      })
    );

    expect(html).toContain('aria-label="Navegação inferior móvel"');
    expect(html).toContain('href="/obras/obra-123"');
    expect(html).toContain("Início");
    expect(html).toContain('href="/obras/obra-123/financeiro"');
    expect(html).toContain("Financeiro");
    expect(html).toContain("Ação rápida");
    expect(html).toContain('href="/obras/obra-123/evolucao"');
    expect(html).toContain("Evolução");
    expect(html).toContain("Mais");
  });

  it("renders global bottom navigation with 3 actions on root pages", () => {
    currentPath = "/obras";
    const html = renderToStaticMarkup(
      React.createElement(MobileBottomBar, {
        works: [],
      })
    );

    expect(html).toContain('aria-label="Navegação inferior móvel"');
    expect(html).toContain('href="/obras"');
    expect(html).toContain("Obras");
    expect(html).toContain('href="/obras/nova"');
    expect(html).toContain("Nova Obra");
    expect(html).toContain('href="/configuracoes"');
    expect(html).toContain("Ajustes");
  });
});
