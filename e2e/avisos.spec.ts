import { expect, test } from "@playwright/test";
import { createLocalE2EUser } from "./local-supabase";
import { signIn } from "./helpers";

test.describe("avisos de vencimento", () => {
  test.skip(process.env.CONSTRULINK_E2E_CONFIG !== "valid", "requer Supabase local e sessão Auth real");

  test("link Avisos no menu e tela conforme a chave VAPID", async ({ page }) => {
    const user = await createLocalE2EUser();
    try {
      await signIn(page, user.email, user.password);
      await expect(page).toHaveURL(/\/obras$/);
      await page.getByRole("navigation", { name: "Navegação principal" }).getByRole("link", { name: "Avisos" }).click();
      await expect(page).toHaveURL(/\/avisos$/);
      await expect(page.getByRole("heading", { name: "Avisos", level: 1 })).toBeVisible();
      if (process.env.VAPID_PUBLIC_KEY) {
        await expect(page.getByRole("button", { name: "Ativar neste aparelho", exact: true })).toBeVisible();
        await expect(page.getByLabel("Antecedência")).toHaveValue("3");
        await expect(page.getByLabel("Receber avisos de contas a pagar")).toBeChecked();
      } else {
        await expect(page.getByText("Avisos indisponíveis no momento.")).toBeVisible();
      }
    } finally {
      await user.dispose();
    }
  });
});
