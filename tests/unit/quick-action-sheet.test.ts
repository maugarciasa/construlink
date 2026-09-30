import { describe, expect, it, vi } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QuickActionSheet } from "@/components/layout/quick-action-sheet";

describe("QuickActionSheet", () => {
  it("renders quick action items when open", () => {
    const handleClose = vi.fn();
    const html = renderToStaticMarkup(
      React.createElement(QuickActionSheet, {
        isOpen: true,
        onClose: handleClose,
        workId: "obra-123",
      })
    );

    expect(html).toContain('role="dialog"');
    expect(html).toContain("Ações rápidas da obra");
    expect(html).toContain("/obras/obra-123/financeiro/novo");
    expect(html).toContain("/obras/obra-123/comprovantes");
    expect(html).toContain("/obras/obra-123/compras");
    expect(html).toContain("/obras/obra-123/evolucao");
    expect(html).toContain("Cancelar");
  });

  it("does not render dialog content when closed", () => {
    const html = renderToStaticMarkup(
      React.createElement(QuickActionSheet, {
        isOpen: false,
        onClose: vi.fn(),
        workId: "obra-123",
      })
    );

    expect(html).toBe("");
  });
});
