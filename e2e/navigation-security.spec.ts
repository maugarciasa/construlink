import { expect, test } from "@playwright/test";
import { createLocalE2EUser } from "./local-supabase";
import { createWork, signIn } from "./helpers";

test("private navigation does not retain another account's work after logout", async ({ page }) => {
  test.skip(process.env.CONSTRULINK_E2E_CONFIG !== "valid", "requires local Supabase");
  const owner = await createLocalE2EUser();
  const other = await createLocalE2EUser();
  try {
    await signIn(page, owner.email, owner.password);
    const workId = await createWork(page, "Obra privada da navegação");
    await page.getByRole("link", { name: "Categorias", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Categorias", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Sair", exact: true }).first().click();
    await expect(page).toHaveURL(/\/entrar$/);
    await page.goto(`/obras/${workId}/categorias`);
    await expect(page).toHaveURL(/\/entrar$/);
    await signIn(page, other.email, other.password);
    await expect(page).toHaveURL(/\/obras$/);
    for (const suffix of ["", "/categorias", "/orcamento", "/despesas", "/despesas/nova"]) {
      await page.goto(`/obras/${workId}${suffix}`);
      await expect(page.getByRole("heading", { name: "Página não encontrada" })).toBeVisible();
      await expect(page.getByText("Obra privada da navegação", { exact: true })).toHaveCount(0);
    }
  } finally {
    await owner.dispose();
    await other.dispose();
  }
});
