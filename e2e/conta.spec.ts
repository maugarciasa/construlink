import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createLocalE2EUser } from "./local-supabase";
import { createWork, signIn } from "./helpers";

test.describe("minha conta", () => {
  test.skip(process.env.CONSTRULINK_E2E_CONFIG !== "valid", "requer Supabase local e sessão Auth real");

  test("exporta os dados em JSON", async ({ page }) => {
    const owner = await createLocalE2EUser();
    try {
      await signIn(page, owner.email, owner.password);
      const name = `Obra Exportada ${randomUUID()}`;
      await createWork(page, name);
      await page.goto("/conta");
      const download = page.waitForEvent("download");
      await page.getByRole("link", { name: "Baixar meus dados" }).click();
      const file = await download;
      expect(file.suggestedFilename()).toMatch(/^construlink-dados-\d{4}-\d{2}-\d{2}\.json$/);
      const data = JSON.parse(await readFile((await file.path())!, "utf8"));
      expect(data.works.map((w: { name: string }) => w.name)).toEqual([name]);
      expect(data.categories).toHaveLength(5);
    } finally {
      await owner.dispose();
    }
  });

  test("exportação sem sessão responde 401", async ({ request }) => {
    const response = await request.get("/api/conta/exportar");
    expect(response.status()).toBe(401);
    expect(await response.json()).toEqual({ error: "Entre na sua conta para baixar seus dados." });
  });

  test("senha errada não exclui; senha certa exclui e impede novo login", async ({ page }) => {
    const owner = await createLocalE2EUser();
    let deleted = false;
    try {
      await signIn(page, owner.email, owner.password);
      await createWork(page, `Obra Excluída ${randomUUID()}`);
      await page.goto("/conta");

      await page.getByLabel("Senha atual", { exact: true }).fill("senha-errada");
      await page.getByRole("button", { name: "Excluir minha conta" }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Excluir conta" }).click();
      await expect(page.locator("#delete-account-error")).toHaveText("Senha incorreta.");

      await page.getByLabel("Senha atual", { exact: true }).fill(owner.password);
      await page.getByRole("button", { name: "Excluir minha conta" }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Excluir conta" }).click();
      await expect(page).toHaveURL(/\/entrar\?conta=excluida$/);
      await expect(page.getByText("Sua conta foi excluída.")).toBeVisible();
      deleted = true;

      await signIn(page, owner.email, owner.password);
      await expect(page.getByText("E-mail ou senha inválidos.")).toBeVisible();
    } finally {
      // the account is already gone: dispose would fail on deleteUser
      if (!deleted) await owner.dispose();
    }
  });
});

test("política de privacidade é pública e linkada da landing e do cadastro", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Política de privacidade" }).click();
  await expect(page).toHaveURL(/\/privacidade$/);
  await expect(page.getByRole("heading", { level: 1, name: "Política de privacidade" })).toBeVisible();
  await expect(page.getByText("mauriliogarciasa@gmail.com")).toBeVisible();

  await page.goto("/cadastrar");
  await expect(page.getByRole("link", { name: "política de privacidade" })).toHaveAttribute("href", "/privacidade");
});
