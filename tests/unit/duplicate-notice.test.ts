import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { DuplicateNotice } from "@/modules/expenses/duplicate-notice";

it("'Salvar mesmo assim' não é botão submit (Enter não confirma)", () => {
  const html = renderToStaticMarkup(React.createElement(DuplicateNotice, { description: "x", saving: false, onReview: () => {}, onConfirm: () => {} }));
  expect(html).not.toContain('type="submit"');
  expect(html).toMatch(/<button[^>]*type="button"[^>]*>Salvar mesmo assim<\/button>/);
});

it("exibe o motivo real quando informado (ex.: foto repetida)", () => {
  const html = renderToStaticMarkup(React.createElement(DuplicateNotice, {
    description: "Cimento CP-II",
    message: "Esta foto de nota já foi usada em outra despesa desta obra.",
    saving: false,
    onReview: () => {},
    onConfirm: () => {},
  }));
  expect(html).toContain("Esta foto de nota já foi usada em outra despesa desta obra: Cimento CP-II");
});
