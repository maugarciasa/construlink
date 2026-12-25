import { expect, test, type Locator, type Page } from "@playwright/test";
import { createLocalE2EUser } from "./local-supabase";
import { createWork, openMobileNavigation, signIn, waitForPrivateHydration } from "./helpers";

const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
/** Largura do texto cortada por reticências ou pelo contêiner, em px. */
const clipped = (el: Locator) => el.evaluate((node) => node.scrollWidth - node.clientWidth);
const lines = (el: Locator) => el.evaluate((node) => {
  const range = document.createRange();
  range.selectNodeContents(node);
  return new Set([...range.getClientRects()].map((rect) => Math.round(rect.top))).size;
});
const enlarge = (page: Page, percent: number) => page.addStyleTag({ content: `html { font-size: ${percent}%; }` });

test.describe("leitura e alcance no celular", () => {
  test.skip(process.env.CONSTRULINK_E2E_CONFIG !== "valid", "requer Supabase local e Auth real");
  test.use({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true });

  test("menu Mais mostra todas as seções sem rolar, com Avisos, e a página não vaza por trás das barras", async ({ page }) => {
    const owner = await createLocalE2EUser();
    try {
      await signIn(page, owner.email, owner.password);
      const workId = await createWork(page, "Reforma da casa da família Albuquerque");
      await page.goto(`/obras/${workId}`);
      await waitForPrivateHydration(page);
      const blur = (el: Locator) => el.evaluate((node) => getComputedStyle(node).backdropFilter);
      expect(await blur(page.getByRole("navigation", { name: "Navegação inferior móvel" }))).toContain("blur");

      await openMobileNavigation(page);
      const drawer = page.getByRole("dialog", { name: "Navegação principal" });
      expect(await blur(drawer)).toContain("blur");
      const nav = drawer.getByRole("navigation", { name: "Navegação da obra" });
      // app instalado e Safari com as barras à mostra, no menor iPhone à venda
      for (const height of [667, 553]) {
        await page.setViewportSize({ width: 375, height });
        for (const label of ["Avisos", "Relatórios", "Assistente", "Categorias", "Profissionais", "Diário", "Cronograma", "Medição", "Estoque", "Documentos", "Cotações", "Notas"]) {
          const link = nav.getByRole("link", { name: label, exact: true });
          await expect(link, `${label} em ${height} px`).toBeInViewport({ ratio: 1 });
          expect((await link.boundingBox())!.height, label).toBeGreaterThanOrEqual(44);
        }
      }

      await page.setViewportSize({ width: 320, height: 568 });
      await enlarge(page, 200);
      for (const label of ["Profissionais", "Documentos"]) {
        const text = nav.getByRole("link", { name: label, exact: true }).locator("span");
        expect(await lines(text), `${label} em uma linha a 200%`).toBe(1);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

      await nav.getByRole("link", { name: "Avisos", exact: true }).tap();
      await expect(page).toHaveURL("/avisos");
    } finally {
      await owner.dispose();
    }
  });

  test("abas, atalhos e Curva S não cortam o texto", async ({ page }) => {
    const owner = await createLocalE2EUser();
    try {
      await signIn(page, owner.email, owner.password);
      const workId = await createWork(page, "Casa da Serra");
      const category = await owner.client.from("categories").select("id").eq("work_id", workId).limit(1).single();
      // a ordem de lançamento, e não a alfabética, define os atalhos de fornecedor
      for (const counterparty of ["Zeca Materiais", "Ana Pinturas", "Depósito Central"]) {
        const expense = await owner.client.from("expenses").insert({ owner_id: owner.id, work_id: workId, category_id: category.data!.id, description: "Compra", amount_cents: 123_456_700, occurred_on: daysAgo(40), counterparty }).select("id").single();
        if (expense.error) throw expense.error;
      }
      await page.setViewportSize({ width: 320, height: 640 });
      for (const size of [100, 130, 200]) {
        await page.goto(`/obras/${workId}/despesas`);
        await waitForPrivateHydration(page);
        await enlarge(page, size);
        const tabs = page.getByRole("navigation", { name: "Visão do módulo de despesas" });
        for (const label of ["Lançamentos", "Por produto"]) expect(await lines(tabs.getByText(label, { exact: true })), `${label} a ${size}%`).toBe(1);

        await page.goto(`/obras/${workId}/despesas/nova`);
        await waitForPrivateHydration(page);
        await enlarge(page, size);
        for (const label of [page.locator(".receipt-quick [aria-hidden]").getByText("Foto da nota", { exact: true }), page.locator(".receipt-quick").getByText("Gravar áudio", { exact: true })]) {
          await expect(label).toBeVisible();
          expect(await clipped(label), `atalho a ${size}%`).toBeLessThanOrEqual(0);
        }
        // os dois botões de salvar quebram entre palavras, nunca no meio delas, e deixam o formulário à vista
        const actions = page.locator(".expense-actions");
        expect(await lines(actions.getByRole("button", { name: "Salvar despesa" })), `Salvar despesa a ${size}%`).toBeLessThanOrEqual(size > 100 ? 2 : 1);
        // acima disso a fonte do navegador também aumenta o "min-height: 32rem" da barra fixa, e ela volta ao fluxo (a ampliação daqui não simula isso)
        if (size <= 130) expect((await actions.boundingBox())!.height, `barra de salvar a ${size}%`).toBeLessThan(640 / 3);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `rolagem lateral a ${size}%`).toBeLessThanOrEqual(0);
      }

      await page.setViewportSize({ width: 375, height: 667 });
      await page.reload();
      await waitForPrivateHydration(page);
      await page.locator("summary").filter({ hasText: "Fornecedor e observação" }).tap();
      await expect(page.getByRole("group", { name: "Sugestões de fornecedores recentes" }).getByRole("button")).toHaveText(["Depósito Central", "Ana Pinturas", "Zeca Materiais"]);

      await page.goto(`/obras/${workId}`);
      await waitForPrivateHydration(page);
      await page.getByRole("tab", { name: "Curva S" }).tap();
      const labels = page.getByRole("tabpanel", { name: "Curva S" }).locator("svg text");
      await expect(labels.first()).toBeVisible();
      const chart = await labels.evaluateAll((nodes) => {
        const svg = nodes[0].closest("svg")!.getBoundingClientRect();
        const scale = svg.width / nodes[0].closest("svg")!.viewBox.baseVal.width;
        return nodes.map((node) => {
          const box = node.getBoundingClientRect();
          return { text: node.textContent, inside: box.left >= svg.left - 0.5 && box.right <= svg.right + 0.5, px: parseFloat(getComputedStyle(node).fontSize) * scale };
        });
      });
      for (const { text, inside, px } of chart) {
        expect(inside, `${text} dentro do gráfico`).toBe(true);
        expect(px, `${text} legível`).toBeGreaterThanOrEqual(11.5);
      }
    } finally {
      await owner.dispose();
    }
  });

  test("a senha pode ser mostrada e escondida no cadastro e no login", async ({ page }) => {
    for (const [path, label] of [["/entrar", "Senha"], ["/cadastrar", "Senha (mínimo 12 caracteres)"]]) {
      await page.goto(path);
      const field = page.getByLabel(label, { exact: true });
      const toggle = page.getByRole("button", { name: "Mostrar senha" }).first();
      await expect(async () => {
        await field.fill("minha senha longa");
        if (await toggle.isVisible()) await toggle.tap();
        await expect(field).toHaveAttribute("type", "text", { timeout: 500 });
      }).toPass();
      await expect(field).toHaveValue("minha senha longa");
      const hide = page.getByRole("button", { name: "Ocultar senha" });
      const box = (await hide.boundingBox())!;
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
      await hide.tap();
      await expect(field).toHaveAttribute("type", "password");
    }
  });
});
