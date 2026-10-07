import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { createLocalE2EUser } from "./local-supabase";
import { createWork, signIn } from "./helpers";

test.describe("despesas da obra", () => {
  test.skip(process.env.CONSTRULINK_E2E_CONFIG !== "valid", "requer Supabase local e sessão Auth real");

  test("criar obra, lançar despesa, conferir no resumo, editar e excluir", async ({ page }) => {
    const owner = await createLocalE2EUser();
    try {
      await signIn(page, owner.email, owner.password);
      const workId = await createWork(page, `Obra E2E ${randomUUID()}`);

      await page.goto(`/obras/${workId}/despesas/nova`);
      await page.getByLabel("Valor (R$)").fill("1.234,56");
      await page.getByLabel("Descrição").fill("Cimento CP-II");
      await page.getByLabel("Fornecedor ou profissional").fill("Depósito Central");
      await page.getByRole("button", { name: "Salvar despesa" }).click();
      await expect(page).toHaveURL(new RegExp(`/obras/${workId}/despesas$`));
      await expect(page.getByRole("link", { name: "Cimento CP-II" })).toBeVisible();

      await page.goto(`/obras/${workId}`);
      await expect(page.getByText(/R\$\s*1\.234,56/).first()).toBeVisible();

      await page.goto(`/obras/${workId}/despesas`);
      await page.getByRole("link", { name: "Cimento CP-II" }).click();
      await page.getByLabel("Valor (R$)").fill("2.000,00");
      await page.getByRole("button", { name: "Salvar despesa" }).click();
      await expect(page).toHaveURL(new RegExp(`/obras/${workId}/despesas$`));
      await expect(page.getByText(/R\$\s*2\.000,00/).first()).toBeVisible();

      await page.getByRole("link", { name: "Cimento CP-II" }).click();
      await page.getByRole("button", { name: "Excluir despesa" }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Excluir despesa" }).click();
      await expect(page).toHaveURL(new RegExp(`/obras/${workId}/despesas$`));
      await expect(page.getByRole("link", { name: "Cimento CP-II" })).toHaveCount(0);
    } finally {
      await owner.dispose();
    }
  });

  test("valor zero mostra erro e não grava", async ({ page }) => {
    const owner = await createLocalE2EUser();
    try {
      await signIn(page, owner.email, owner.password);
      const workId = await createWork(page, `Obra E2E ${randomUUID()}`);
      await page.goto(`/obras/${workId}/despesas/nova`);
      await page.getByLabel("Valor (R$)").fill("0,00");
      await page.getByLabel("Descrição").fill("Nada");
      await page.getByRole("button", { name: "Salvar despesa" }).click();
      await expect(page.locator("#expense-error")).toContainText("maior que zero");
      await page.goto(`/obras/${workId}/despesas`);
      await expect(page.getByRole("heading", { name: "Sem despesas" })).toBeVisible();
    } finally {
      await owner.dispose();
    }
  });

  test("categoria com despesa não pode ser excluída", async ({ page }) => {
    const owner = await createLocalE2EUser();
    try {
      await signIn(page, owner.email, owner.password);
      const workId = await createWork(page, `Obra E2E ${randomUUID()}`);
      await page.goto(`/obras/${workId}/despesas/nova`);
      await page.getByLabel("Valor (R$)").fill("10,00");
      await page.getByLabel("Descrição").fill("Prego");
      await page.getByRole("button", { name: "Salvar despesa" }).click();
      await expect(page).toHaveURL(new RegExp(`/obras/${workId}/despesas$`));

      await page.goto(`/obras/${workId}/categorias`);
      await page.getByRole("button", { name: "Excluir categoria Materiais" }).click();
      await expect(page.getByRole("alert").filter({ hasText: "Categoria tem despesas" })).toBeVisible();
    } finally {
      await owner.dispose();
    }
  });

  test("orçamento salva ao sair do campo", async ({ page }) => {
    const owner = await createLocalE2EUser();
    try {
      await signIn(page, owner.email, owner.password);
      const workId = await createWork(page, `Obra E2E ${randomUUID()}`);
      await page.goto(`/obras/${workId}/orcamento`);
      const field = page.getByLabel("Valor previsto de Materiais");
      await field.fill("5.000,00");
      await field.blur();
      await expect.poll(async () => {
        await page.reload();
        return page.getByLabel("Valor previsto de Materiais").inputValue();
      }).toBe("5000,00");
    } finally {
      await owner.dispose();
    }
  });
});
