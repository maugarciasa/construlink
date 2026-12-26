import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createLocalE2EUser } from "./local-supabase";
import { createWork, signIn, expandExpenseOptions } from "./helpers";
const axeSource = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");
const artifactRoot = process.env.CONSTRULINK_MOBILE_ENGINE === "webkit" ? ".superpowers/mobile-audit/webkit" : ".superpowers/mobile-audit";
const viewports = [{ width: 320, height: 740 }, { width: 390, height: 844 }, { width: 430, height: 932 }, { width: 844, height: 390 }];
type Finding = { route: string; actualRoute?: string; viewport: string; theme: string; issues: string[] };

async function inspect(page: Page) {
  await page.addStyleTag({ content: "nextjs-portal{display:none!important} *,*::before,*::after{transition:none!important;animation:none!important}" });
  return page.evaluate(async (source) => {
    (0, eval)(source);
    const axe = (window as unknown as { axe: { run: (context: Document, options: object) => Promise<{ violations: { id: string; nodes: { target: unknown[] }[] }[] }> } }).axe;
    const { violations } = await axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"] } });
    const modal = document.querySelector("dialog[open]");
    const shown = (node: Element) => node.getClientRects().length && getComputedStyle(node).visibility !== "hidden" && !node.closest(".sr-only") && (!modal || modal.contains(node));
    const name = (node: Element) => (node.getAttribute("aria-label") || node.getAttribute("id") || node.textContent || node.tagName).trim().slice(0, 85);
    const issues = violations.map((v) => `axe ${v.id}: ${v.nodes[0].target.join(" ")}`);
    if (document.documentElement.scrollWidth > window.innerWidth) issues.push("rolagem horizontal do documento");
    for (const node of document.querySelectorAll('.ui-page-back,button,summary,select,input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=file]),textarea,.ui-button,label:has(> input[type=checkbox])')) {
      if (!shown(node)) continue;
      const rect = node.getBoundingClientRect();
      if (rect.height < 43.5 || rect.width < 43.5) issues.push(`alvo menor que 44px: ${name(node)} (${Math.round(rect.width)}x${Math.round(rect.height)})`);
      if (rect.right > window.innerWidth + 1 || rect.left < -1) issues.push(`controle fora da tela: ${name(node)}`);
      if (node.matches("input,select,textarea") && parseFloat(getComputedStyle(node).fontSize) < 16) issues.push(`campo menor que 16px: ${name(node)}`);
    }
    const text = getComputedStyle(document.body).color;
    for (const node of document.querySelectorAll('a[class*="text-[var(--accent)]"]')) {
      if (shown(node) && getComputedStyle(node).color === text) issues.push(`link sem a cor de destaque: ${name(node)}`);
    }
    return issues;
  }, axeSource);
}
async function audit(page: Page, route: string, findings: Finding[], screenshot: string) {
  await page.goto(route);
  await page.locator("h1").first().waitFor();
  for (const theme of ["light", "dark"]) {
    await page.evaluate(value => { document.documentElement.dataset.theme = value; localStorage.setItem("construlink-theme", value); }, theme);
    const size = page.viewportSize()!;
    findings.push({ route, actualRoute: new URL(page.url()).pathname, viewport: `${size.width}x${size.height}`, theme, issues: await inspect(page) });
  }
  // Full-page screenshots can reset Chromium's touch media emulation in landscape.
  // Complete both measurements before capturing; navigation restores the next route's context.
  for (const theme of ["light", "dark"]) {
    await page.evaluate(value => { document.documentElement.dataset.theme = value; }, theme);
    const size = page.viewportSize()!;
    if (size.width === 390 || size.width === 844) await page.screenshot({ path: `${artifactRoot}/${screenshot}-${size.width}-${theme}.png`, fullPage: true, animations: "disabled", caret: "initial" });
  }
}

test.describe("auditoria mobile completa", () => {
  test.skip(process.env.CONSTRULINK_E2E_CONFIG !== "valid", "requer stack isolado");
  test.setTimeout(600_000);
  test("rotas públicas e erros", async ({ page }) => {
    mkdirSync(artifactRoot, { recursive: true });
    const findings: Finding[] = [];
    for (const viewport of viewports) {
      await page.setViewportSize(viewport);
      for (const route of ["/", "/entrar", "/cadastrar", "/recuperar-senha", "/privacidade", "/rota-inexistente", "/transparencia/invalido", "/convite/invalido"]) {
        await audit(page, route, findings, route.replace(/[^a-z]+/g, "-") || "inicio");
      }
    }
    writeFileSync(`${artifactRoot}/public.json`, JSON.stringify(findings, null, 2));
    expect(findings.filter(row => row.issues.length)).toEqual([]);
  });
  test("todos os módulos preenchidos, vazios, opções e navegação", async ({ page }) => {
    mkdirSync(artifactRoot, { recursive: true });
    const owner = await createLocalE2EUser();
    const findings: Finding[] = [];
    try {
      await signIn(page, owner.email, owner.password);
      const workId = await createWork(page, "Reforma completa da casa de praia da família Albuquerque-Nascimento");
      await page.goto(`/obras/${workId}/despesas/nova`);
      await expandExpenseOptions(page);
      await page.getByLabel("Valor (R$)").fill("1.234,56");
      await page.getByLabel("Descrição").fill("Cimento CP-II 50kg para a laje do segundo pavimento");
      await page.getByText("Documentação", { exact: true }).click();
      await page.getByLabel("Fornecedor ou profissional").fill("Depósito Material de Construção Albuquerque Ltda");
      await page.getByLabel("Foto da nota (opcional)").setInputFiles({ name: "nota.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==", "base64") });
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

      const today = new Date().toISOString().slice(0, 10);
      const phase = await owner.client.from("work_phases").insert({ owner_id: owner.id, work_id: workId, name: "Instalação elétrica e hidráulica do segundo pavimento", planned_start: "2026-01-01", planned_end: "2026-12-31", percent_done: 35 });
      expect(phase.error).toBeNull();
      const diary = await owner.client.from("work_diary_entries").insert({ owner_id: owner.id, work_id: workId, note: "Execução das instalações. " + "Observação longa da obra. ".repeat(12), weather: "nublado", workers: 12, progress_pct: 35 });
      expect(diary.error).toBeNull();
      const agreementId = await owner.client.from("professional_agreements").select("id").eq("work_id", workId).single();
      expect(agreementId.error).toBeNull();
      const measurement = await owner.client.from("work_measurements").insert({ owner_id: owner.id, work_id: workId, agreement_id: agreementId.data!.id, measured_on: today, percent_cumulative: 25, amount_cents: 450000, note: "Etapa aprovada após conferência das instalações" });
      expect(measurement.error).toBeNull();
      const publicLink = await owner.client.from("work_public_links").insert({ owner_id: owner.id, work_id: workId, title: "Acompanhamento da construção pela família", show_totals: true, show_categories: true, show_budget: true, show_progress: true }).select("token").single();
      expect(publicLink.error).toBeNull();
      const invite = await owner.client.from("work_invites").insert({ owner_id: owner.id, work_id: workId, role: "viewer" }).select("token").single();
      expect(invite.error).toBeNull();
      const emptyWork = await owner.client.from("works").insert({ owner_id: owner.id, name: "Obra sem registros" }).select("id").single();
      expect(emptyWork.error).toBeNull();
      const routes = ["/obras", "/conta", "/avisos", "/atualizar-senha", `/convite/${invite.data!.token}`, `/transparencia/${publicLink.data!.token}`, `/obras/${workId}`, `/obras/${workId}/despesas`, `/obras/${workId}/despesas/nova`, "/nova-despesa", expensePath, `${expensePath}?editar=1`, ...["categorias", "orcamento", "notas", "profissionais", "medicao", "documentos", "cotacoes", "estoque", "relatorios", "diario", "cronograma"].map(path => `/obras/${workId}/${path}`), ...["diario", "cronograma", "medicao", "documentos", "cotacoes", "estoque", "despesas", "notas"].map(path => `/obras/${emptyWork.data!.id}/${path}`)];
      for (const viewport of viewports) {
        await page.setViewportSize(viewport);
        for (const [index, route] of routes.entries()) await audit(page, route, findings, `module-${index}`);
        await page.goto(`/obras/${workId}/despesas/nova`);
        await expandExpenseOptions(page);
        // o Salvar fixo cobre parte do formulário até a pessoa rolar; no fim da página ele está no lugar natural e não cobre nada
        await page.evaluate(() => window.scrollTo({ top: globalThis.document.documentElement.scrollHeight, behavior: "instant" }));
        for (const theme of ["light", "dark"]) {
          await page.evaluate((value) => { globalThis.document.documentElement.dataset.theme = value; }, theme);
          findings.push({ route: "despesa/opções-abertas", viewport: `${viewport.width}x${viewport.height}`, theme, issues: await inspect(page) });
          const size = page.viewportSize()!;
          if (size.width === 390 || size.width === 844) {
            await page.screenshot({ path: `${artifactRoot}/expense-options-${size.width}-${theme}.png`, fullPage: true, animations: "disabled", caret: "initial" });
          }
        }
        await page.goto(`/obras/${workId}/estoque`);
        for (const label of ["Novo item", "Registrar entrada ou saída", "Editar Areia", "Movimentações recentes"]) {
          await page.locator("summary", { hasText: label }).first().click();
        }
        // a barra fixa inferior cobre o fim do formulário até a pessoa rolar; mede com o campo à vista
        await page.locator("#stock-unit").evaluate((el) => el.scrollIntoView({ block: "center" }));
        findings.push({ route: "estoque/edição-aberta", viewport: `${viewport.width}x${viewport.height}`, theme: "dark", issues: await inspect(page) });
        await page.goto(`/obras/${workId}`);
        const more = page.getByRole("button", { name: "Mais seções da obra" });
        if (await more.isVisible()) {
          await expect(async () => { if (!(await page.getByRole("dialog").isVisible())) await more.click(); await expect(page.getByRole("dialog")).toBeVisible(); }).toPass();
          findings.push({ route: "menu/aberto", viewport: `${viewport.width}x${viewport.height}`, theme: "dark", issues: await inspect(page) });
          await page.keyboard.press("Escape");
        }
        await page.goto("/obras");
        await expect(async () => { if (!(await page.getByRole("dialog", { name: "Nova obra" }).isVisible())) await page.getByRole("button", { name: "Nova obra" }).click(); await expect(page.getByRole("dialog", { name: "Nova obra" })).toBeVisible(); }).toPass();
        findings.push({ route: "nova-obra/dialog", viewport: `${viewport.width}x${viewport.height}`, theme: "dark", issues: await inspect(page) });
        await page.keyboard.press("Escape");
      }
    } finally {
      writeFileSync(`${artifactRoot}/modules.json`, JSON.stringify(findings, null, 2));
      await owner.dispose();
    }
    expect(findings.filter(row => row.issues.length)).toEqual([]);
  });
});
