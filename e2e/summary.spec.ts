import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { createLocalE2EUser } from "./local-supabase";
import { createWork, signIn } from "./helpers";

const todaySP = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
const addDays = (iso: string, days: number) => {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};
const firstOfLastMonth = (iso: string) => {
  const date = new Date(`${iso.slice(0, 7)}-01T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() - 1);
  return date.toISOString().slice(0, 10);
};

test.describe("resumo da obra", () => {
  test.skip(process.env.CONSTRULINK_E2E_CONFIG !== "valid", "requer Supabase local e sessão Auth real");
  test.use({ viewport: { width: 375, height: 812 } });

  test("alerta de orçamento, a pagar, projeção, gráfico e marcar como paga", async ({ page }) => {
    const owner = await createLocalE2EUser();
    const today = todaySP();
    try {
      await signIn(page, owner.email, owner.password);
      const workId = await createWork(page, `Obra E2E ${randomUUID()}`);
      await expect(page.getByRole("link", { name: "Lançar primeira despesa" })).toBeVisible();
      await page.locator("summary").filter({ hasText: "Ajustes da obra" }).click();
      await expect(page.getByRole("heading", { name: "Ajustes da obra", exact: true })).toBeVisible();

      await page.goto(`/obras/${workId}/orcamento`);
      const planned = page.getByLabel("Valor previsto de Materiais");
      await planned.fill("400,00");
      await planned.blur();
      await expect(page.getByText("Salvo")).toBeVisible();

      await page.goto(`/obras/${workId}/despesas/nova`);
      await page.getByLabel("Valor (R$)").fill("300,00");
      await page.getByLabel("Descrição").fill("Areia");
      await page.getByLabel("Data", { exact: true }).fill(firstOfLastMonth(today));
      await page.getByRole("button", { name: "Salvar despesa" }).click();
      await expect(page).toHaveURL(new RegExp(`/obras/${workId}/despesas$`));

      await page.goto(`/obras/${workId}/despesas/nova`);
      await page.getByLabel("Valor (R$)").fill("90,00");
      await page.getByLabel("Descrição").fill("Brita");
      await page.getByText("Vou pagar depois", { exact: true }).click();
      await page.getByLabel("Vencimento").fill(addDays(today, 3));
      await page.getByRole("button", { name: "Salvar despesa" }).click();
      await expect(page).toHaveURL(new RegExp(`/obras/${workId}/despesas$`));

      await page.goto(`/obras/${workId}`);
      await page.locator("summary").filter({ hasText: "Ajustes da obra" }).click();
      const endForm = page.locator("form", { has: page.getByLabel("Previsão de término") });
      await page.getByLabel("Previsão de término").fill(addDays(today, 60));
      await endForm.getByRole("button", { name: "Salvar" }).click();
      await expect(endForm.getByRole("status")).toHaveText("Previsão salva");
      await page.reload();

      await expect(page.getByText("Atenção · 97%").first()).toBeVisible();
      const payables = page.getByRole("region", { name: "A pagar" });
      await expect(payables.getByText(/R\$\s*90,00/).first()).toBeVisible();
      await expect(payables.getByText("Brita")).toBeVisible();
      await expect(page.getByRole("region", { name: "Projeção" })).toContainText("No ritmo atual, a obra vai custar cerca de");
      await expect(page.getByRole("img", { name: /^Gasto por mês de / })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

      await payables.getByRole("link", { name: "Ver despesas a pagar" }).click();
      await expect(page).toHaveURL(new RegExp(`/obras/${workId}/despesas\\?situacao=a-pagar$`));
      await expect(page.getByRole("link", { name: "Areia" })).toHaveCount(0);
      await expect(page.getByText(/^A pagar · vence \d{2}\/\d{2}$/)).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await page.getByRole("button", { name: "Marcar como paga: Brita" }).click();
      await expect(page.getByRole("link", { name: "Brita" })).toHaveCount(0);

      await page.goto(`/obras/${workId}/despesas?situacao=pagas`);
      await expect(page.getByRole("link", { name: "Brita" })).toBeVisible();
      await expect(page.getByRole("link", { name: "Areia" })).toBeVisible();
    } finally {
      await owner.dispose();
    }
  });
});
