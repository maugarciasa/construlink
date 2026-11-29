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

      // 2. Segunda compra reaproveitando o produto padronizado (com variação de caixa/espaço)
      await page.goto(`/obras/${workId}/despesas/nova`);
      await page.getByLabel("Produto ou material").first().fill("  cimento cp ii 50kg ");
      await expect(page.getByText("Padronizado: Cimento CP-II 50kg")).toBeVisible();
      await page.getByLabel("Qtd").first().fill("5");
      await page.getByLabel("Unidade").first().selectOption("sc");
      await page.getByLabel("Valor unit. (R$)").first().fill("40,00");
      await expect(page.getByLabel("Valor (R$)")).toHaveValue("200,00");

      await page.getByRole("button", { name: "Salvar despesa", exact: true }).click();
      await expect(page).toHaveURL(`/obras/${workId}/despesas`);

      // 3. Visão consolidada "Por produto"
      await page.getByRole("link", { name: "Por produto" }).click();
      await expect(page).toHaveURL(new RegExp(`/obras/${workId}/despesas\\?.*visao=produtos`));
      await expect(page.getByRole("link", { name: "Cimento CP-II 50kg" })).toBeVisible();
      await expect(page.getByText("15 sc")).toBeVisible();
      await expect(page.getByText("580,00")).toBeVisible();
      await expect(page.getByText("860,00")).toBeVisible();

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
