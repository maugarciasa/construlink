import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { createLocalE2EUser } from "./local-supabase";
import { createWork, signIn, expandExpenseOptions } from "./helpers";

function validKey() {
  const base = "35" + "2503" + "11222333000181" + "65" + "001" + "000123456" + "1" + "87654321";
  let sum = 0;
  let weight = 2;
  for (let i = base.length - 1; i >= 0; i--) {
    sum += Number(base[i]) * weight;
    weight = weight === 9 ? 2 : weight + 1;
  }
  const rest = sum % 11;
  return base + (rest < 2 ? 0 : 11 - rest);
}

test.describe("galeria de notas e chave da nota", () => {
  test.skip(process.env.CONSTRULINK_E2E_CONFIG !== "valid", "requer Supabase local e sessão Auth real");

  test("chave válida preenche a observação e a data; a nota salva aparece na galeria", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    const owner = await createLocalE2EUser();
    try {
      await signIn(page, owner.email, owner.password);
      const workId = await createWork(page, `Obra Notas ${randomUUID()}`);
      await page.goto(`/obras/${workId}/despesas/nova`);
      await expandExpenseOptions(page);

      const key = validKey();
      await page.getByLabel("Chave da nota (opcional)").fill(`https://exemplo.test/qr?p=${key}|2|1|1|ABC`);
      await expect(page.getByLabel("Observação")).toHaveValue(`NF-e ${key}`);
      await expect(page.getByLabel("Data")).toHaveValue("2025-03-01");
      await expect(page.getByText("A chave não traz o valor; confira os campos.")).toBeVisible();
      // sem BarcodeDetector no Chromium de teste o botão fica escondido
      await expect(page.getByRole("button", { name: "Ler QR" })).toHaveCount(0);

      await page.getByLabel("Valor (R$)").fill("80,00");
      await page.getByLabel("Descrição").fill("Areia lavada");
      await page.getByLabel("Fornecedor ou profissional").fill("Depósito Norte");
      await page.getByLabel("Foto da nota (opcional)").setInputFiles({ name: "nota.png", mimeType: "image/png", buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]) });
      await page.getByRole("button", { name: "Salvar despesa" }).click();
      await expect(page).toHaveURL(new RegExp(`/obras/${workId}/despesas$`));

      await page.goto(`/obras/${workId}/notas`);
      await expect(page.getByRole("link", { name: "Areia lavada", exact: true })).toBeVisible();
      await expect(page.getByText("Depósito Norte")).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

      await page.getByLabel("Buscar").fill("nada disso");
      await page.getByRole("button", { name: "Filtrar" }).click();
      await expect(page.getByRole("heading", { name: "Sem notas" })).toBeVisible();
    } finally {
      await owner.dispose();
    }
  });
});
