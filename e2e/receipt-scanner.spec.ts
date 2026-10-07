import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { createLocalE2EUser } from "./local-supabase";
import { createWork, signIn } from "./helpers";

test.describe("foto da nota na despesa", () => {
  test.skip(process.env.CONSTRULINK_E2E_CONFIG !== "valid", "requer Supabase local e sessão Auth real");

  test("campo de foto aceita câmera e galeria e o botão Ler nota só habilita com arquivo", async ({ page }) => {
    const owner = await createLocalE2EUser();
    try {
      await signIn(page, owner.email, owner.password);
      const workId = await createWork(page, `Obra Scanner ${randomUUID()}`);
      await page.goto(`/obras/${workId}/despesas/nova`);

      const fileInput = page.getByLabel("Foto da nota (opcional)");
      // sem `capture`, o celular oferece câmera, galeria e arquivos (capture forçaria só a câmera)
      await expect(fileInput).not.toHaveAttribute("capture", /.*/);
      await expect(fileInput).toHaveAttribute("accept", "image/jpeg,image/png,image/webp,application/pdf");

      await expect(page.getByRole("button", { name: "Gravar áudio" })).toBeVisible();

      const scan = page.getByRole("button", { name: "Ler nota" });
      await expect(scan).toBeDisabled();
      await fileInput.setInputFiles({ name: "nota.png", mimeType: "image/png", buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47]) });
      await expect(scan).toBeEnabled();
    } finally {
      await owner.dispose();
    }
  });

  test("despesa salva com foto mostra o link da nota na edição", async ({ page }) => {
    const owner = await createLocalE2EUser();
    try {
      await signIn(page, owner.email, owner.password);
      const workId = await createWork(page, `Obra Foto ${randomUUID()}`);
      await page.goto(`/obras/${workId}/despesas/nova`);
      await page.getByLabel("Valor (R$)").fill("50,00");
      await page.getByLabel("Descrição").fill("Compra com nota");
      await page.getByLabel("Foto da nota (opcional)").setInputFiles({ name: "nota.png", mimeType: "image/png", buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]) });
      await page.getByRole("button", { name: "Salvar despesa" }).click();
      await expect(page).toHaveURL(new RegExp(`/obras/${workId}/despesas$`));
      await page.getByRole("link", { name: "Compra com nota" }).click();
      await expect(page.getByRole("link", { name: "Ver nota 1" })).toBeVisible();
    } finally {
      await owner.dispose();
    }
  });
});
