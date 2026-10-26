import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Estes módulos são importados por componentes "use client"; importar zod aqui leva ~30 KB gzip ao navegador.
describe("constantes usadas no cliente", () => {
  it.each([
    "src/modules/documents/labels.ts",
    "src/modules/expenses/payment-methods.ts",
    "src/modules/transparency/paths.ts",
  ])("%s não importa zod", (file) => {
    expect(readFileSync(file, "utf8")).not.toMatch(/from ["']zod["']/);
  });
});
