import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { createLocalE2EUser } from "./local-supabase";
import { createWork, signIn } from "./helpers";

test.describe("relatórios", () => {
  test.skip(process.env.CONSTRULINK_E2E_CONFIG !== "valid", "requer Supabase local e sessão Auth real");
  test.use({ viewport: { width: 375, height: 812 } });

  test("baixa Excel e PDF no celular e bloqueia quem não entrou", async ({ page, playwright, baseURL }) => {
    const owner = await createLocalE2EUser();
    try {
      await signIn(page, owner.email, owner.password);
      const workId = await createWork(page, `Obra Relatório ${randomUUID()}`);

      await page.goto(`/obras/${workId}/despesas/nova`);
      await page.getByLabel("Valor (R$)").fill("150,00");
      await page.getByLabel("Descrição").fill("=Cimento");
      await page.getByRole("button", { name: "Salvar despesa" }).click();
      await expect(page).toHaveURL(new RegExp(`/obras/${workId}/despesas$`));

      await page.goto(`/obras/${workId}/relatorios`);
      await expect(page.getByRole("heading", { name: "Relatórios" })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

      const excel = page.getByRole("link", { name: "Baixar Excel" });
      const pdf = page.getByRole("link", { name: "Baixar PDF" });
      for (const link of [excel, pdf]) expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);

      for (const [link, type, ext] of [
        [excel, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "xlsx"],
        [pdf, "application/pdf", "pdf"],
      ] as const) {
        const href = (await link.getAttribute("href"))!;
        const response = await page.request.get(href);
        expect(response.status()).toBe(200);
        expect(response.headers()["content-type"]).toBe(type);
        expect(response.headers()["content-disposition"]).toMatch(new RegExp(`^attachment; filename="relatorio-Obra-Relatorio-[A-Za-z0-9-]+\.${ext}"$`));
        expect(response.headers()["cache-control"]).toBe("no-store");
        const bytes = await response.body();
        expect(bytes.subarray(0, ext === "pdf" ? 5 : 2).toString("latin1")).toBe(ext === "pdf" ? "%PDF-" : "PK");

        const [download] = await Promise.all([page.waitForEvent("download"), link.click()]);
        expect(download.suggestedFilename()).toMatch(new RegExp(`\.${ext}$`));
      }

      // o link acompanha o filtro na tela, sem passo de aplicar
      await page.getByLabel("Situação").selectOption("a-pagar");
      const [filtered] = await Promise.all([page.waitForEvent("download"), excel.click()]);
      expect(new URL(filtered.url()).searchParams.get("situacao")).toBe("a-pagar");

      const bad = await page.request.get(`/api/obras/${workId}/export?format=pdf&de=2026-10&ate=2026-01`);
      expect(bad.status()).toBe(400);

      const anonymous = await playwright.request.newContext({ baseURL });
      const denied = await anonymous.get(`/api/obras/${workId}/export?format=xlsx`);
      expect(denied.status()).toBe(401);
      expect(await denied.json()).toEqual({ error: "Entre na sua conta para baixar o relatório." });
      await anonymous.dispose();
    } finally {
      await owner.dispose();
    }
  });
});
