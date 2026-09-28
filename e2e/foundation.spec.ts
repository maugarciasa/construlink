import { expect, test } from "@playwright/test";

test("a página inicial abre com estado de configuração controlado", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Minha Obra" })).toBeVisible();
  await expect(page.getByRole("alert")).toContainText("Configuração do Supabase");
});
