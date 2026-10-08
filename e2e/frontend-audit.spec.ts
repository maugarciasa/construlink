import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createLocalE2EUser } from "./local-supabase";
import { createWork, signIn } from "./helpers";

const axeSource = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");
const widths = [320, 390, 768] as const;
const themes = ["light", "dark"] as const;
const publicPages = ["/entrar", "/cadastrar", "/recuperar-senha", "/", "/rota-que-nao-existe"];

/** Violações WCAG 2.2 AA (e boas práticas do axe) mais rolagem lateral da página aberta. */
async function problems(page: Page) {
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
  return page.evaluate(async (source) => {
    (0, eval)(source);
    const axe = (window as unknown as { axe: { run: (context: Document, options: object) => Promise<{ violations: { id: string; nodes: { target: unknown[] }[] }[] }> } }).axe;
    const { violations } = await axe.run(document, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"] },
    });
    return {
      axe: violations.map((violation) => `${violation.id}: ${violation.nodes[0].target.join(" ")}`),
      overflow: document.documentElement.scrollWidth > window.innerWidth,
    };
  }, axeSource);
}

async function sweep(page: Page, paths: string[]) {
  for (const width of widths) {
    await page.setViewportSize({ width, height: width < 700 ? 800 : 900 });
    for (const theme of themes) {
      for (const path of paths) {
        await page.goto(path);
        await page.locator("h1").first().waitFor();
        await page.evaluate((value) => { document.documentElement.dataset.theme = value; }, theme);
        await page.waitForTimeout(300); // as cores têm transição de 120 ms; o axe lê a cor já assentada
        const found = await problems(page);
        expect(found, `${path} a ${width}px no tema ${theme}`).toEqual({ axe: [], overflow: false });
      }
    }
  }
}

test.describe("auditoria de frontend", () => {
  test.skip(process.env.CONSTRULINK_E2E_CONFIG !== "valid", "requer Supabase local e Auth real");
  test.setTimeout(300_000);

  test("páginas públicas e 404 sem violação WCAG 2.2 AA nem rolagem lateral", async ({ page }) => {
    await sweep(page, publicPages);
  });

  test("páginas da obra sem violação WCAG 2.2 AA nem rolagem lateral", async ({ page }) => {
    const owner = await createLocalE2EUser();
    try {
      await signIn(page, owner.email, owner.password);
      const workId = await createWork(page, "Reforma completa da casa de praia da família Albuquerque-Nascimento");
      await page.goto(`/obras/${workId}/despesas/nova`);
      await page.getByLabel("Valor (R$)").fill("1.234,56");
      await page.getByLabel("Descrição").fill("Cimento CP-II 50kg para a laje do segundo pavimento");
      await page.getByRole("button", { name: "Salvar despesa" }).click();
      await expect(page).toHaveURL(new RegExp(`/obras/${workId}/despesas$`));
      const expensePath = (await page.getByRole("link", { name: /Cimento/ }).first().getAttribute("href"))!;

      await sweep(page, [
        "/obras",
        `/obras/${workId}`,
        `/obras/${workId}/despesas`,
        `/obras/${workId}/despesas/nova`,
        expensePath,
        `/obras/${workId}/categorias`,
        `/obras/${workId}/orcamento`,
        `/obras/${workId}/notas`,
        `/obras/${workId}/profissionais`,
        `/obras/${workId}/relatorios`,
        `/obras/${workId}/nao-existe`,
      ]);
    } finally {
      await owner.dispose();
    }
  });
});
