import { globSync, readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { LoadError } from "@/components/ui";

it("junta a mensagem e o botão que tenta de novo", () => {
  const html = renderToStaticMarkup(createElement(LoadError, null, "Não foi possível carregar o diário."));
  expect(html).toContain('role="alert">Não foi possível carregar o diário.</p>');
  expect(html).toMatch(/<button[^>]*>Tentar de novo<\/button>/);
});

// O app instalado não tem botão de recarregar: pedir isso deixa a pessoa sem saída.
it("nenhuma tela manda recarregar a página", () => {
  const files = globSync("src/**/*.{ts,tsx}");
  expect(files.length).toBeGreaterThan(100);
  expect(files.filter((file) => /(recarregue|atualize) a página/i.test(readFileSync(file, "utf8")))).toEqual([]);
});
