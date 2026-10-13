import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { createLocalE2EUser } from "./local-supabase";
import { createWork, signIn } from "./helpers";

test.describe("ciclo de vida da obra", () => {
  test.skip(process.env.CONSTRULINK_E2E_CONFIG !== "valid", "requer Supabase local e sessão Auth real");

  test("arquivar move para a seção de arquivadas e reativar volta; excluir obra vazia", async ({ page }) => {
    const owner = await createLocalE2EUser();
    try {
      await signIn(page, owner.email, owner.password);
      const name = `Obra Ciclo ${randomUUID()}`;
      const workId = await createWork(page, name);

      await page.locator("summary").filter({ hasText: "Ajustes da obra" }).click();
      await page.getByRole("button", { name: "Arquivar" }).click();
      await expect(page).toHaveURL(/\/obras$/);
      await expect(page.getByText("Obras arquivadas (1)")).toBeVisible();

      await page.goto(`/obras/${workId}`);
      await page.locator("summary").filter({ hasText: "Ajustes da obra" }).click();
      await page.getByRole("button", { name: "Reativar" }).click();
      await expect(page.getByRole("button", { name: "Arquivar" })).toBeVisible();

      await page.getByRole("button", { name: "Excluir", exact: true }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Excluir obra" }).click();
      await expect(page).toHaveURL(/\/obras$/);
      await expect(page.getByRole("link", { name })).toHaveCount(0);
    } finally {
      await owner.dispose();
    }
  });

  test("obra com despesa não pode ser excluída", async ({ page }) => {
    const owner = await createLocalE2EUser();
    try {
      await signIn(page, owner.email, owner.password);
      const workId = await createWork(page, `Obra Protegida ${randomUUID()}`);
      await page.goto(`/obras/${workId}/despesas/nova`);
      await page.getByLabel("Valor (R$)").fill("10,00");
      await page.getByLabel("Descrição").fill("Prego");
      await page.getByRole("button", { name: "Salvar despesa" }).click();
      await expect(page).toHaveURL(new RegExp(`/obras/${workId}/despesas$`));

      await page.goto(`/obras/${workId}`);
      await page.locator("summary").filter({ hasText: "Ajustes da obra" }).click();
      await page.getByRole("button", { name: "Excluir", exact: true }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Excluir obra" }).click();
      await expect(page.locator("#delete-error")).toContainText("tem despesas");
    } finally {
      await owner.dispose();
    }
  });
});
