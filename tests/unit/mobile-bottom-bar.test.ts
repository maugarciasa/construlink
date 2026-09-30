import { describe, expect, it, vi } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MobileBottomBar } from "@/components/layout/mobile-bottom-bar";

vi.mock("next/navigation", () => ({
  usePathname: () => "/obras/obra-123/financeiro",
}));

describe("MobileBottomBar", () => {
  it("renders contextual work bottom navigation with 5 actions", () => {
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
});
