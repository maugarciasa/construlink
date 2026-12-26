import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createLocalE2EUser } from "./local-supabase";
import { createWork, signIn, expandExpenseOptions } from "./helpers";

const axeSource = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");
const widths = [320, 375, 390, 430, 768] as const;
const themes = ["light", "dark"] as const;
const publicPages = ["/entrar", "/cadastrar", "/recuperar-senha", "/", "/privacidade", "/rota-que-nao-existe"];

/**
 * Violações WCAG 2.2 AA (e boas práticas do axe), rolagem lateral, controles abaixo de 44px de altura,
 * valores e datas partidos em duas linhas e células de um mesmo cartão sobrepostas.
 */
async function problems(page: Page) {
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
  return page.evaluate(async (source) => {
    (0, eval)(source);
    const axe = (window as unknown as { axe: { run: (context: Document, options: object) => Promise<{ violations: { id: string; nodes: { target: unknown[] }[] }[] }> } }).axe;
    const { violations } = await axe.run(document, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"] },
    });
    const shown = (element: Element) => element.getClientRects().length > 0 && getComputedStyle(element).visibility !== "hidden";
    const name = (element: Element) => `${element.tagName.toLowerCase()} "${(element.getAttribute("aria-label") ?? element.textContent ?? "").trim().slice(0, 30)}"`;
    const smallControls = [...document.querySelectorAll("button, select, input:not([type=checkbox]):not([type=radio]):not([type=hidden]), [role=switch]")]
      .filter((element) => shown(element) && !element.closest(".sr-only") && element.getBoundingClientRect().height < 44)
      .map(name);
    // linhas de texto ocupadas: um retângulo por linha de cada nó de texto
    const lines = (element: Element) => {
      const tops = new Set<number>();
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const range = document.createRange();
        range.selectNodeContents(node);
        for (const rect of range.getClientRects()) if (rect.width > 0) tops.add(Math.round(rect.top));
      }
      return tops.size;
    };
    const brokenValues = [...document.querySelectorAll(".data-table [data-numeric], .stat-value")]
      .filter((element) => shown(element) && lines(element) > 1)
      .map(name);
    const overlaps: string[] = [];
    for (const row of document.querySelectorAll(".data-table tbody tr")) {
      // a ação da linha (excluir) fica de propósito no canto do cartão, sobre o recuo do título
      const cells = [...row.children].filter((cell) => shown(cell) && !cell.hasAttribute("data-actions")).map((cell) => ({ cell, rect: cell.getBoundingClientRect() }));
      // texto que vaza da própria célula sem reticências cobre a vizinha
      for (const { cell } of cells) {
        if (getComputedStyle(cell).overflowX === "visible" && cell.scrollWidth > cell.clientWidth + 1) overlaps.push(`${name(cell)} vaza`);
      }
      for (const [index, a] of cells.entries()) {
        for (const b of cells.slice(index + 1)) {
          const width = Math.min(a.rect.right, b.rect.right) - Math.max(a.rect.left, b.rect.left);
          const height = Math.min(a.rect.bottom, b.rect.bottom) - Math.max(a.rect.top, b.rect.top);
          if (width > 1 && height > 1) overlaps.push(`${name(a.cell)} × ${name(b.cell)}`);
        }
      }
    }
    return {
      axe: violations.map((violation) => `${violation.id}: ${violation.nodes[0].target.join(" ")}`),
      overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      smallControls,
      brokenValues,
      overlaps,
    };
  }, axeSource);
}

async function sweep(page: Page, paths: string[]) {
  for (const width of widths) {
    await page.setViewportSize({ width, height: width < 700 ? 800 : 900 });
    for (const path of paths) {
      await page.goto(path);
      await page.locator("h1").first().waitFor();
      // sem transição, a troca de tema assenta na hora e o axe lê a cor final (sem espera fixa)
      await page.addStyleTag({ content: "*,*::before,*::after{transition:none!important}" });
      // os dois temas na mesma carga: recarregar por tema dobrava o tempo e estourava o limite
      for (const theme of themes) {
        await page.evaluate((value) => { document.documentElement.dataset.theme = value; }, theme);
        const found = await problems(page);
        expect.soft(found, `${path} a ${width}px no tema ${theme}`).toEqual({ axe: [], overflow: false, smallControls: [], brokenValues: [], overlaps: [] });
        if (width === 320 || width === 390) {
          await page.screenshot({ path: test.info().outputPath(`${path.replaceAll("/", "-")}-${width}-${theme}.png`), fullPage: true, animations: "disabled" });
        }
      }
    }
  }
}

test.describe("auditoria de frontend", () => {
  test.skip(process.env.CONSTRULINK_E2E_CONFIG !== "valid", "requer Supabase local e Auth real");
  test.setTimeout(600_000);

  test("páginas públicas e 404 sem violação WCAG 2.2 AA nem rolagem lateral", async ({ page }) => {
    await sweep(page, publicPages);
  });

  test("páginas da obra sem violação WCAG 2.2 AA nem rolagem lateral", async ({ page }) => {
    const owner = await createLocalE2EUser();
    try {
      await signIn(page, owner.email, owner.password);
      const workId = await createWork(page, "Reforma completa da casa de praia da família Albuquerque-Nascimento");
      await page.goto(`/obras/${workId}/despesas/nova`);
      await expandExpenseOptions(page);
      await page.getByLabel("Valor (R$)").fill("1.234,56");
      await page.getByLabel("Descrição").fill("Cimento CP-II 50kg para a laje do segundo pavimento");
      await page.getByText("Documentação", { exact: true }).click();
      await page.getByLabel("Fornecedor ou profissional").fill("Depósito Material de Construção Albuquerque Ltda");
      await page.getByText("Vou pagar depois", { exact: true }).click();
      await page.getByLabel("Vencimento").fill(new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10));
      await page.getByRole("button", { name: "Salvar despesa" }).click();
      await expect(page).toHaveURL(new RegExp(`/obras/${workId}/despesas$`));
      const expensePath = (await page.getByRole("link", { name: /Cimento/ }).first().getAttribute("href"))!;
      // combinado com nome longo: exercita o cartão de profissional com a ação no canto
      const agreement = await owner.client.from("professional_agreements").insert({
        owner_id: owner.id, work_id: workId, name: "João da Silva Pereira Albuquerque (pedreiro)", kind: "empreitada", agreed_cents: 1_800_000,
      });
      if (agreement.error) throw agreement.error;
      // documento a vencer e cotação decidida com duas propostas: exercita as tabelas e o formulário de lançamento
      const documentPath = `${owner.id}/${workId}/${randomUUID()}.pdf`;
      const pdf = new TextEncoder().encode("%PDF-1.4\n%%EOF");
      const uploaded = await owner.client.storage.from("work-files").upload(documentPath, pdf, { contentType: "application/pdf" });
      if (uploaded.error) throw uploaded.error;
      const document = await owner.client.from("work_files").insert({
        owner_id: owner.id, work_id: workId, kind: "document", doc_type: "alvara", title: "Alvará de construção da Prefeitura Municipal de Albuquerque",
        storage_path: documentPath, mime_type: "application/pdf", size_bytes: pdf.byteLength, expires_on: new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10),
      });
      if (document.error) throw document.error;
      const quote = await owner.client.from("work_quotes").insert({
        owner_id: owner.id, work_id: workId, item: "Cimento CP-II 50kg para a laje do segundo pavimento", quantity: 50, unit: "sacos", status: "decided",
      }).select("id").single();
      if (quote.error) throw quote.error;
      const offers = await owner.client.from("work_quote_offers").insert([
        { owner_id: owner.id, work_id: workId, quote_id: quote.data.id, supplier: "Depósito Material de Construção Albuquerque Ltda", total_cents: 1_234_567, delivery_days: 7, chosen: false },
        { owner_id: owner.id, work_id: workId, quote_id: quote.data.id, supplier: "Casa do Construtor", total_cents: 1_100_000, delivery_days: null, chosen: true },
      ]);
      if (offers.error) throw offers.error;
      // item de nome longo com saldo negativo e outro abaixo do mínimo: exercita a tabela, os selos e a lista de compras
      const items = await owner.client.from("work_stock_items").insert([
        { owner_id: owner.id, work_id: workId, name: "Cimento CP-II 50kg para a laje do segundo pavimento", unit: "sacos", min_qty: 10 },
        { owner_id: owner.id, work_id: workId, name: "Areia", unit: "m³", min_qty: 2.5 },
      ]).select("id");
      if (items.error) throw items.error;
      const moves = await owner.client.from("work_stock_moves").insert([
        { owner_id: owner.id, work_id: workId, item_id: items.data[0].id, kind: "out", qty: 1234.567 },
        { owner_id: owner.id, work_id: workId, item_id: items.data[1].id, kind: "in", qty: 1 },
      ]);
      if (moves.error) throw moves.error;

      await sweep(page, [
        "/obras",
        "/conta",
        "/avisos",
        "/atualizar-senha",
        `/obras/${workId}`,
        `/obras/${workId}/despesas`,
        `/obras/${workId}/despesas/nova`,
        expensePath,
        `${expensePath}?editar=1`,
        `/obras/${workId}/categorias`,
        `/obras/${workId}/orcamento`,
        `/obras/${workId}/notas`,
        `/obras/${workId}/profissionais`,
        `/obras/${workId}/medicao`,
        `/obras/${workId}/documentos`,
        `/obras/${workId}/cotacoes`,
        `/obras/${workId}/estoque`,
        `/obras/${workId}/relatorios`,
        `/obras/${workId}/diario`,
        `/obras/${workId}/cronograma`,
        `/obras/${workId}/nao-existe`,
      ]);
    } finally {
      await owner.dispose();
    }
  });
});
