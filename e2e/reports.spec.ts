import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { createLocalE2EUser } from "./local-supabase";

const appUrl = "http://localhost:3000";

async function signIn(page: Page, email: string, password: string) {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
}

test.describe("relatórios financeiros", () => {
  test.skip(process.env.MINHA_OBRA_E2E_CONFIG !== "valid", "requer Supabase local e sessão Auth real");

  test("filtra eventos e baixa PDF, XLSX e CSV reais", async ({ page }) => {
    const owner = await createLocalE2EUser();
    try {
      await signIn(page, owner.email, owner.password);
      await page.getByLabel("Nome da obra").fill("Relatório " + randomUUID());
      await page.getByRole("button", { name: "Criar obra" }).click();
      await expect(page.getByRole("heading", { name: /Relatório / })).toBeVisible();
      await expect(page).toHaveURL(/\/obras\/[0-9a-f-]{36}$/i);
      const workId = new URL(page.url()).pathname.split("/").at(-1);
      expect(workId).toMatch(/^[0-9a-f-]{36}$/i);

      await page.goto("/obras/" + workId + "/relatorios");
      await expect(page.getByRole("heading", { name: "Relatórios financeiros" })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Gastos por etapa" })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Gastos por ambiente" })).toBeVisible();
      await page.locator('input[name="from"]').fill("2026-09-01");
      await page.locator('input[name="to"]').fill("2026-09-28");
      await page.getByRole("button", { name: "Aplicar filtros" }).click();
      await expect(page).toHaveURL(/from=2026-09-01/);

      const pdfDownloadPromise = page.waitForEvent("download");
      await page.getByRole("link", { name: "Baixar PDF" }).click();
      const pdfDownload = await pdfDownloadPromise;
      const pdfPath = await pdfDownload.path();
      expect(pdfDownload.suggestedFilename()).toMatch(/\.pdf$/);
      expect((await readFile(pdfPath!)).subarray(0, 5).toString("latin1")).toBe("%PDF-");

      const xlsxDownloadPromise = page.waitForEvent("download");
      await page.getByRole("link", { name: "Baixar XLSX" }).click();
      const xlsxDownload = await xlsxDownloadPromise;
      const xlsxPath = await xlsxDownload.path();
      expect(xlsxDownload.suggestedFilename()).toMatch(/\.xlsx$/);
      expect((await readFile(xlsxPath!)).subarray(0, 2).toString("latin1")).toBe("PK");

      const csvLink = page.getByRole("link", { name: "Baixar CSV" });
      expect(await csvLink.getAttribute("href")).toContain("from=2026-09-01");
      const csvDownloadPromise = page.waitForEvent("download");
      await csvLink.click();
      const csvDownload = await csvDownloadPromise;
      expect(csvDownload.suggestedFilename()).toMatch(/\.csv$/);
      const csv = await readFile((await csvDownload.path())!, "utf8");
      expect(csv).toContain("\uFEFFsecao;item;referencia;");
      expect(csv).toContain("relatorio;filtro_de;2026-09-01");
    } finally {
      await owner.dispose();
    }
  });

  test("recusa usuário anônimo e não revela relatório de obra alheia", async ({ browser, page }) => {
    const owner = await createLocalE2EUser();
    const other = await createLocalE2EUser();
    const otherContext = await browser.newContext({ baseURL: appUrl });
    const otherPage = await otherContext.newPage();
    try {
      await signIn(page, owner.email, owner.password);
      await page.getByLabel("Nome da obra").fill("Privacidade " + randomUUID());
      await page.getByRole("button", { name: "Criar obra" }).click();
      await expect(page).toHaveURL(/\/obras\/[0-9a-f-]{36}$/i);
      const workId = new URL(page.url()).pathname.split("/").at(-1);
      expect(workId).toMatch(/^[0-9a-f-]{36}$/i);

      const anonymousContext = await browser.newContext({ baseURL: appUrl });
      try {
        const anonymous = await anonymousContext.request.get("/api/obras/" + workId + "/relatorios?formato=pdf");
        expect(anonymous.status()).toBe(401);
        const anonymousCsv = await anonymousContext.request.get("/api/obras/" + workId + "/relatorios?formato=csv");
        expect(anonymousCsv.status()).toBe(401);
      } finally {
        await anonymousContext.close();
      }

      await signIn(otherPage, other.email, other.password);
      await expect(otherPage).toHaveURL(/\/obras\/nova$/);
      const foreignStatus = await otherPage.evaluate(async (url) => {
        const response = await fetch(url, { credentials: "same-origin" });
        return response.status;
      }, "/api/obras/" + workId + "/relatorios?formato=xlsx");
      expect(foreignStatus).toBe(404);
      const foreignCsvStatus = await otherPage.evaluate(async (url) => {
        const response = await fetch(url, { credentials: "same-origin" });
        return response.status;
      }, "/api/obras/" + workId + "/relatorios?formato=csv");
      expect(foreignCsvStatus).toBe(404);
    } finally {
      await otherContext.close();
      await owner.dispose();
      await other.dispose();
    }
  });
});
