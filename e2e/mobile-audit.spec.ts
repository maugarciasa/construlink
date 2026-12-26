import { expect, test, type Page } from "@playwright/test";
import { createLocalE2EUser } from "./local-supabase";
import { createWork, signIn } from "./helpers";

async function contained(page: Page, label: string) {
  const metrics = await page.evaluate(() => ({ width: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth,
    wide: [...document.querySelectorAll("main *, header *, nav *")].filter(e => !e.closest(".sr-only") && e.getClientRects().length && e.getBoundingClientRect().right > document.documentElement.clientWidth + 1).slice(0, 20).map(e => ({ tag: e.tagName, cls: e.className, text: e.textContent?.slice(0, 30), width: e.getBoundingClientRect().width })) }));
  if (metrics.scroll > metrics.width) console.log(label, JSON.stringify(metrics));
  await expect.soft(async () => {
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), label).toBeLessThanOrEqual(0);
  }).toPass({ timeout: 2000 });
}

test.describe("auditoria mobile de estados", () => {
  test.skip(process.env.CONSTRULINK_E2E_CONFIG !== "valid", "requer Supabase local");
  test.use({ viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true });

  test("formulários de senha não podem enviar credenciais antes do JavaScript", async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL, javaScriptEnabled: false, viewport: { width: 320, height: 640 } });
    try {
      const page = await context.newPage();
      for (const path of ["/entrar", "/cadastrar"]) {
        await page.goto(path);
        const form = page.locator("form").filter({ has: page.locator('input[type="password"]') });
        await expect.soft(form).toHaveAttribute("method", "post");
        await expect.soft(form.locator('button[type="submit"]')).toBeDisabled();
      }
    } finally { await context.close(); }
  });

  test("toque, área segura, rotação e diálogos mantêm controles alcançáveis", async ({ page }, info) => {
    const owner = await createLocalE2EUser();
    try {
      await signIn(page, owner.email, owner.password);
      const workId = await createWork(page, "Obra para auditoria de toque");
      for (const viewport of [{ width: 320, height: 568 }, { width: 390, height: 844 }, { width: 430, height: 932 }, { width: 667, height: 375 }]) {
        await page.setViewportSize(viewport);
        await page.addStyleTag({ content: ":root { --sab: 34px; }" });
        const bar = page.getByRole("navigation", { name: "Navegação inferior móvel" });
        for (const control of await bar.locator("a,button").all()) {
          await expect(control).toBeInViewport();
          await expect(async () => {
            const box = (await control.boundingBox())!;
            expect(box.height).toBeGreaterThanOrEqual(44);
            expect(await control.evaluate(el => { const r = el.getBoundingClientRect(); return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); })).toBe(true);
          }).toPass();
        }
        const more = bar.getByRole("button", { name: "Mais seções da obra" });
        await more.tap();
        const dialog = page.getByRole("dialog", { name: "Navegação principal" });
        await expect(dialog).toBeVisible();
        const close = dialog.getByRole("button", { name: "Fechar navegação" });
        await expect(close).toBeInViewport();
        await close.tap();
        await expect(more).toBeFocused();
        await expect(page.locator("body")).not.toHaveCSS("overflow", "hidden");
      }
      await page.setViewportSize({ width: 320, height: 320 });
      await page.goto("/obras");
      const create = page.getByRole("dialog", { name: "Nova obra" });
      await expect(async () => {
        await page.getByRole("button", { name: "Nova obra", exact: true }).tap();
        await expect(create).toBeVisible({ timeout: 1_000 });
      }).toPass({ timeout: 15_000 });
      await expect(create).toBeVisible();
      await expect(create.getByLabel("Nome da obra")).toBeFocused();
      await create.getByRole("button", { name: "Cancelar" }).tap();
      await expect(create).not.toBeVisible();
      await expect(page.getByRole("button", { name: "Nova obra", exact: true })).toBeFocused();
      await page.setViewportSize({ width: 320, height: 568 });
      await page.goto(`/obras/${workId}/cronograma`);
      await page.getByLabel("Fase", { exact: true }).waitFor();
      await expect.poll(() => page.evaluate(async () => Boolean((await navigator.serviceWorker.getRegistration("/"))?.active))).toBe(true);
      await expect(async () => {
        await page.evaluate(() => {
        const event = new Event("beforeinstallprompt", { cancelable: true });
        Object.defineProperties(event, { prompt: { value: async () => undefined }, userChoice: { value: Promise.resolve({ outcome: "dismissed", platform: "test" }) } });
        window.dispatchEvent(event);
        });
        await expect(page.getByRole("button", { name: "Instalar app" })).toBeVisible({ timeout: 1_000 });
      }).toPass({ timeout: 15_000 });
      const save = page.getByRole("button", { name: "Salvar fase", exact: true });
      await save.scrollIntoViewIfNeeded();
      expect(await save.evaluate(el => { const r = el.getBoundingClientRect(); return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); }), "Instalar app não intercepta Salvar fase").toBe(true);
      await page.screenshot({ path: info.outputPath("pwa-safe-area-320.png") });
    } finally { await owner.dispose(); }
  });

  test("a largura útil considera a barra de rolagem", async ({ page }) => {
    await page.goto("/entrar");
    await page.addStyleTag({ content: "html { overflow-y: scroll; scrollbar-gutter: stable; }" });
    await contained(page, "login com barra de rolagem");
  });

  test("diário, cronograma e confirmações cabem com dados longos e texto ampliado", async ({ page }, info) => {
    // mais de dez visitas a páginas pesadas: com next dev frio, 30 s não bastam
    test.setTimeout(120_000);
    const owner = await createLocalE2EUser();
    try {
      await signIn(page, owner.email, owner.password);
      const workId = await createWork(page, "Reforma da casa da família Albuquerque");
      await page.goto(`/obras/${workId}/categorias`);
      await page.getByRole("button", { name: "Editar categoria Mão de obra" }).tap();
      const kind = page.getByLabel("Tipo de Mão de obra", { exact: true });
      expect.soft(await kind.evaluate((el) => {
        const select = el as HTMLSelectElement;
        const style = getComputedStyle(select);
        const canvas = document.createElement("canvas");
        const context = canvas.getContext("2d")!;
        context.font = `${style.fontSize} ${style.fontFamily}`;
        return select.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - 20 - context.measureText(select.selectedOptions[0].text).width;
      }), "tipo de categoria legível sem corte").toBeGreaterThanOrEqual(0);
      await page.goto(`/obras/${workId}/cronograma`);
      const phaseName = "Impermeabilização e acabamento da cobertura da casa principal";
      await page.getByLabel("Fase", { exact: true }).fill(phaseName);
      await page.getByLabel("Início previsto").fill("2026-01-01");
      await page.getByLabel("Fim previsto").fill("2026-12-31");
      await page.getByLabel("Andamento (%)").fill("75");
      await page.getByRole("button", { name: "Salvar fase", exact: true }).tap();
      await expect(page.getByRole("heading", { name: phaseName })).toBeVisible();
      for (const width of [320, 390, 430]) {
        await page.setViewportSize({ width, height: 640 });
        await contained(page, `cronograma ${width}`);
        await page.screenshot({ path: info.outputPath(`cronograma-${width}.png`), fullPage: true });
      }
      await page.setViewportSize({ width: 320, height: 640 });
      await page.getByRole("button", { name: `Excluir fase ${phaseName}` }).tap();
      const dialog = page.getByRole("dialog", { name: `Excluir a fase ${phaseName}?` });
      await expect(dialog).toBeVisible();
      await page.screenshot({ path: info.outputPath("confirmacao-320.png") });
      await page.getByRole("button", { name: "Cancelar", exact: true }).tap();
      await expect(dialog).not.toBeVisible();
      await expect(page.getByRole("button", { name: `Excluir fase ${phaseName}` })).toBeFocused();
      await page.goto(`/obras/${workId}/diario`);
      await page.getByLabel("O que foi feito").fill("Assentamento das peças da fachada e preparação da cobertura.");
      await page.getByLabel("Pessoas na obra").fill("12");
      await page.getByLabel("Andamento (%)").fill("50");
      await page.getByRole("button", { name: "Salvar registro", exact: true }).tap();
      await expect(page.getByText("Assentamento das peças da fachada e preparação da cobertura.", { exact: true })).toBeVisible();
      for (const width of [320, 390, 430]) {
        await page.setViewportSize({ width, height: 640 });
        await contained(page, `diário ${width}`);
        await page.screenshot({ path: info.outputPath(`diario-${width}.png`), fullPage: true });
      }
      await page.setViewportSize({ width: 320, height: 640 });
      await page.addStyleTag({ content: "html { font-size: 200%; }" });
      await contained(page, "diário texto 200%");
      await page.screenshot({ path: info.outputPath("diario-texto-200.png"), fullPage: true });
      for (const section of ["", "/despesas", "/despesas/nova", "/categorias", "/orcamento", "/profissionais", "/cronograma", "/medicao", "/documentos", "/cotacoes", "/estoque", "/notas", "/relatorios"]) {
        await page.goto(`/obras/${workId}${section}`);
        await page.locator("h1").waitFor();
        await page.addStyleTag({ content: "html { font-size: 200%; }" });
        await contained(page, `${section || "resumo"} texto 200%`);
        await page.screenshot({ path: info.outputPath(`${section.replaceAll("/", "-") || "resumo"}-texto-200.png`), fullPage: true, animations: "disabled" });
      }
    } finally { await owner.dispose(); }
  });
});
