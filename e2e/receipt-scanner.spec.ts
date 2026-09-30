import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { createLocalE2EUser } from "./local-supabase";
import { deleteLocalFinancialFixtures } from "../tests/helpers/local-cleanup";

async function signIn(page: Page, email: string, password: string) {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
}

test.describe("reconhecimento de comprovantes na nova despesa", () => {
  test.skip(process.env.CONSTRULINK_E2E_CONFIG !== "valid", "requer Supabase local e sessão Auth real");

  test("exibe o botão de escaneamento com atributos corretos de câmera e galeria", async ({ page }) => {
    const owner = await createLocalE2EUser();
    let workId: string | undefined;
    try {
      await signIn(page, owner.email, owner.password);
      await page.getByLabel("Nome da obra").fill(`Obra Scanner ${randomUUID()}`);
      await page.getByRole("button", { name: "Criar obra" }).click();
      await expect(page.getByRole("heading", { name: /Obra Scanner/ })).toBeVisible();
      workId = new URL(page.url()).pathname.split("/").at(-1);

      await page.goto(`/obras/${workId}/financeiro/novo`);
      
      // Verifica presença do botão de escaneamento com IA
      const scanButton = page.getByRole("button", { name: /Escanear comprovante com IA/i });
      await expect(scanButton).toBeVisible();

      // Verifica input de arquivo acessível com capture="environment"
      const fileInput = page.locator('input[type="file"][accept*="image/jpeg"]');
      await expect(fileInput).toHaveAttribute("capture", "environment");
      await expect(fileInput).toHaveAttribute("accept", "image/jpeg,image/png,image/webp,application/pdf");
    } finally {
      if (workId) {
        deleteLocalFinancialFixtures([workId]);
      }
      await owner.dispose();
    }
  });
});
