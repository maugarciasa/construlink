import { expect, test } from "@playwright/test";
import { createLocalE2EUser } from "./local-supabase";
import { createWork, signIn } from "./helpers";

test.describe("produtos estruturados e consolidação em despesas", () => {
  test.skip(process.env.CONSTRULINK_E2E_CONFIG !== "valid", "requires local Supabase");

  test("cadastra múltiplos produtos com cálculo automático, evita duplicidade, filtra e consolida", async ({ page }) => {
    const owner = await createLocalE2EUser();
    try {
      await signIn(page, owner.email, owner.password);
      const workId = await createWork(page, "Obra Produtos E2E");

      // 1. Primeira compra com 2 produtos na mesma nota
      await page.goto(`/obras/${workId}/despesas/nova`);
      await page.getByText("Detalhar produtos (opcional)").click();
      await page.getByLabel("Produto ou material").first().fill("Cimento CP-II 50kg");
      await page.getByLabel("Qtd").first().fill("10");
      await page.getByLabel("Unidade").first().selectOption("sc");
      await page.getByLabel("Valor unit. (R$)").first().fill("38,00");
      await expect(page.getByLabel("Total item (R$)")).toHaveValue("380,00");

      await page.getByRole("button", { name: "Adicionar produto" }).click();
      await page.getByLabel("Produto ou material").nth(1).fill("Areia média");
      await page.getByLabel("Qtd").nth(1).fill("2");
      await page.getByLabel("Unidade").nth(1).selectOption("m³");
      await page.getByLabel("Total item (R$)").nth(1).fill("280,00");
      await expect(page.getByLabel("Valor unit. (R$)").nth(1)).toHaveValue("140,00");

      await expect(page.getByLabel("Valor (R$)")).toHaveValue("660,00");
      await expect(page.getByLabel("Descrição")).toHaveValue("Cimento CP-II 50kg, Areia média");

      await page.getByRole("button", { name: "Salvar despesa", exact: true }).click();
      await expect(page).toHaveURL(`/obras/${workId}/despesas`);

      // 2. Segunda compra reaproveitando o produto padronizado via teclado + cálculo automático
      await page.goto(`/obras/${workId}/despesas/nova`);
      await page.getByText("Detalhar produtos (opcional)").click();
      const prodInput = page.getByLabel("Produto ou material").first();
      await prodInput.fill("cimento");
      await prodInput.press("ArrowDown");
      await prodInput.press("Enter");
      await expect(page.getByText("Padronizado: Cimento CP-II 50kg")).toBeVisible();
      await expect(page.getByLabel("Unidade").first()).toHaveValue("sc");
      await page.getByLabel("Qtd").first().fill("5");
      await page.getByLabel("Valor unit. (R$)").first().fill("40,00");
      await expect(page.getByLabel("Valor (R$)")).toHaveValue("200,00");

      // Valor manual maior (ex.: frete) não deve ser sobrescrito ao editar item; botão "Usar soma" fica disponível
      await page.getByLabel("Valor (R$)").fill("220,00");
      await page.getByLabel("Qtd").first().fill("6");
      await expect(page.getByLabel("Total item (R$)")).toHaveValue("240,00");
      await expect(page.getByLabel("Valor (R$)")).toHaveValue("220,00");
      await expect(page.getByText(/Soma dos produtos:.*240,00/)).toBeVisible();
      await page.getByRole("button", { name: "Usar soma" }).click();
      await expect(page.getByLabel("Valor (R$)")).toHaveValue("240,00");

      await page.getByLabel("Qtd").first().fill("5");
      await expect(page.getByLabel("Valor (R$)")).toHaveValue("200,00");

      await page.getByRole("button", { name: "Salvar despesa", exact: true }).click();
      await expect(page).toHaveURL(`/obras/${workId}/despesas`);

      // 3. Visão consolidada "Por produto" + busca com subtotal + layout mobile sem colisão
      await page.getByRole("link", { name: "Por produto" }).click();
      await expect(page).toHaveURL(new RegExp(`/obras/${workId}/despesas\\?.*visao=produtos`));
      await expect(page.getByRole("link", { name: "Cimento CP-II 50kg" })).toBeVisible();
      await expect(page.getByText("15 sc")).toBeVisible();
      await expect(page.getByText("580,00")).toBeVisible();
      await expect(page.getByText("860,00")).toBeVisible();

      // o texto da busca começa depois da lupa
      expect(await page.getByLabel("Buscar produto").evaluate((input) => {
        const icon = input.parentElement!.querySelector("svg")!.getBoundingClientRect();
        return input.getBoundingClientRect().left + parseFloat(getComputedStyle(input).paddingLeft) - icon.right;
      })).toBeGreaterThanOrEqual(4);
      await page.getByLabel("Buscar produto").fill("cimento");
      await expect(page.getByText(/1 produto encontrado · Subtotal:.*580,00/)).toBeVisible();
      await page.getByLabel("Buscar produto").fill("");

      await page.setViewportSize({ width: 390, height: 844 });
      const titleBox = await page.getByRole("link", { name: "Cimento CP-II 50kg" }).boundingBox();
      const actionBox = await page.getByRole("button", { name: "Padronizar Cimento CP-II 50kg" }).boundingBox();
      expect(titleBox).not.toBeNull();
      expect(actionBox).not.toBeNull();
      if (titleBox && actionBox) {
        const overlaps =
          titleBox.x < actionBox.x + actionBox.width &&
          titleBox.x + titleBox.width > actionBox.x &&
          titleBox.y < actionBox.y + actionBox.height &&
          titleBox.y + titleBox.height > actionBox.y;
        expect(overlaps).toBe(false);
      }
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
      expect(overflow).toBe(false);
      await page.setViewportSize({ width: 1280, height: 800 });

      // 4. Padronizar/renomear produto
      await page.getByRole("button", { name: "Padronizar Cimento CP-II 50kg" }).click();
      await page.getByLabel("Nome padrão do produto").fill("Cimento Votoran CP-II 50kg");
      await page.getByRole("button", { name: "Salvar padrão" }).click();
      await expect(page.getByRole("link", { name: "Cimento Votoran CP-II 50kg" })).toBeVisible();

      // 5. Filtrar lançamentos clicando no produto consolidado
      await page.getByRole("link", { name: "Cimento Votoran CP-II 50kg" }).click();
      await expect(page).toHaveURL(new RegExp(`/obras/${workId}/despesas\\?produto=`));
      await expect(page.getByText("2 despesas")).toBeVisible();
      await expect(page.getByText("Total em Cimento Votoran CP-II 50kg:")).toBeVisible();
    } finally {
      await owner.dispose();
    }
  });
});
