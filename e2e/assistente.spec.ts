import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { createLocalE2EUser } from "./local-supabase";
import { createWork, signIn, secondaryContext } from "./helpers";

test.describe("assistente de obra", () => {
  test.skip(process.env.CONSTRULINK_E2E_CONFIG !== "valid", "requer Supabase local e sessão Auth real");

  test("dono vê assistente indisponível sem chaves; lançador recebe página não encontrada", async ({ page, browser }) => {
    test.slow();
    const owner = await createLocalE2EUser();
    const launcher = await createLocalE2EUser();
    const launcherContext = await secondaryContext(browser);

    try {
      await signIn(page, owner.email, owner.password);
      const name = `Obra Assistente ${randomUUID()}`;
      const workId = await createWork(page, name);

      // Dono acessa o assistente (sem chaves no ambiente de teste)
      await page.goto(`/obras/${workId}/assistente`);
      await expect(page.getByRole("heading", { name: "Assistente", exact: true })).toBeVisible();
      await expect(page.getByText("Assistente indisponível no momento")).toBeVisible();

      // Dono convida lançador
      await page.goto(`/obras/${workId}`);
      await page.locator("summary").filter({ hasText: "Ajustes da obra" }).click();
      await page.getByLabel("Papel da pessoa").selectOption("launcher");
      await page.getByRole("button", { name: "Gerar link de convite" }).click();
      const link = page.getByLabel("Link do convite");
      await expect(link).toHaveValue(/\/convite\/[0-9a-f-]{36}$/);
      const url = await link.inputValue();

      // Lançador aceita convite
      const guest = await launcherContext.newPage();
      await guest.goto(url);
      await guest.getByLabel("E-mail").fill(launcher.email);
      await guest.getByLabel("Senha", { exact: true }).fill(launcher.password);
      await guest.getByRole("button", { name: "Entrar" }).click();
      await expect(guest).toHaveURL(new URL(url).pathname);
      await guest.getByRole("button", { name: "Aceitar convite" }).click();

      // Lançador não vê o link na navegação
      await expect(guest.getByRole("link", { name: "Assistente", exact: true })).toHaveCount(0);

      // Lançador recebe página não encontrada ao navegar direto
      await guest.goto(`/obras/${workId}/assistente`);
      await expect(guest.getByRole("heading", { name: "Página não encontrada" })).toBeVisible();
    } finally {
      await launcherContext.close();
      await launcher.dispose();
      await owner.dispose();
    }
  });
});
