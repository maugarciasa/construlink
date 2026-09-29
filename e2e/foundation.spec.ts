import { expect, test } from "@playwright/test";

test("a página inicial abre com estado de configuração controlado", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Construlink" })).toBeVisible();
  const configurationAlert = page.locator("main").getByRole("alert");
  if (process.env.CONSTRULINK_E2E_CONFIG === "valid") {
    await expect(page.getByText("Aplicação pronta para configurar sua primeira obra.")).toBeVisible();
    await expect(configurationAlert).toHaveCount(0);
  } else {
    await expect(configurationAlert).toContainText("Configuração do Supabase");
  }
});
