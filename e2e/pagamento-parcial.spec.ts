import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { createLocalE2EUser } from "./local-supabase";
import { createWork, signIn } from "./helpers";

test.describe("pagamento parcial", () => {
  test.skip(process.env.CONSTRULINK_E2E_CONFIG !== "valid", "requer Supabase local e sessão Auth real");
  test.setTimeout(180_000);

  test("lança aos poucos, paga, quita, estorna e reflete no resumo e na lista", async ({ page }) => {
    const owner = await createLocalE2EUser();
    try {
      await signIn(page, owner.email, owner.password);
      const workId = await createWork(page, `Obra parcial ${randomUUID()}`);

      await page.goto(`/obras/${workId}/despesas/nova`);
      await page.getByLabel("Valor (R$)").fill("150.000,00");
      await page.getByLabel("Descrição", { exact: true }).fill("Pedreiro empreitada");
      await page.getByText("Vou pagar aos poucos", { exact: true }).click();
      await page.getByRole("button", { name: "Salvar despesa" }).click();
      await expect(page).toHaveURL(new RegExp(`/obras/${workId}/despesas$`));

      await page.getByRole("link", { name: "Pedreiro empreitada", exact: true }).click();
      const remaining = page.locator("dl > div", { hasText: "Restante" });
      const percent = page.locator("dl > div", { hasText: "% quitado" });
      const form = page.locator("#pagamento-form");
      await expect(page.getByText("Pendente", { exact: true })).toBeVisible();
      await expect(remaining).toContainText("R$ 150.000,00");

      await page.getByLabel("Valor pago (R$)").fill("30.000,00");
      await form.getByRole("button", { name: "Registrar pagamento" }).click();
      await expect(form.getByRole("status")).toContainText("Pagamento registrado.");
      await expect(remaining).toContainText("R$ 120.000,00");
      await expect(percent).toContainText("20%");
      await expect(page.getByText("Parcialmente paga", { exact: true })).toBeVisible();

      await page.getByLabel("Valor pago (R$)").fill("45.000,00");
      await form.getByRole("button", { name: "Registrar pagamento" }).click();
      await expect(form.getByRole("status")).toContainText("Pagamento registrado.");
      await expect(remaining).toContainText("R$ 75.000,00");

      await page.getByLabel("Valor pago (R$)").fill("80.000,00");
      await form.getByRole("button", { name: "Registrar pagamento" }).click();
      await expect(form.getByText(/passa do saldo devedor/)).toBeVisible();

      await form.getByRole("button", { name: "Pagar o restante" }).click();
      // centsToInput (igual ao campo de valor da despesa) grava com separador de milhar.
      await expect(page.getByLabel("Valor pago (R$)")).toHaveValue("75.000,00");
      await form.getByRole("button", { name: "Registrar pagamento" }).click();
      await expect(page.getByText("Quitada", { exact: true })).toBeVisible();
      await expect(percent).toContainText("100%");

      const item = page.getByRole("listitem").filter({ hasText: "45.000,00" });
      await item.getByRole("button", { name: /^Estornar pagamento de \d{2}\/\d{2}\/\d{4}$/ }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Estornar pagamento" }).click();
      await expect(item.getByText("Estornado", { exact: true })).toBeVisible();
      await expect(remaining).toContainText("R$ 45.000,00");

      await page.goto(`/obras/${workId}`);
      await expect(page.getByText(/A pagar\s*R\$\s*45\.000,00/).first()).toBeVisible();

      await page.goto(`/obras/${workId}/despesas`);
      await expect(page.getByText("Parcialmente paga", { exact: true })).toBeVisible();
      await expect(page.getByRole("link", { name: "Registrar pagamento" })).toBeVisible();
    } finally {
      await owner.dispose();
    }
  });

  test("avisa ao converter despesa já paga em pagamento aos poucos", async ({ page }) => {
    const owner = await createLocalE2EUser();
    try {
      await signIn(page, owner.email, owner.password);
      const workId = await createWork(page, `Obra aviso ${randomUUID()}`);

      await page.goto(`/obras/${workId}/despesas/nova`);
      await page.getByLabel("Valor (R$)").fill("5.000,00");
      await page.getByLabel("Descrição", { exact: true }).fill("Cimento já pago");
      await page.getByRole("button", { name: "Salvar despesa" }).click();
      await expect(page).toHaveURL(new RegExp(`/obras/${workId}/despesas$`));

      await page.getByRole("link", { name: "Cimento já pago", exact: true }).click();
      await page.getByRole("link", { name: "Editar", exact: true }).click();
      await expect(page.getByRole("heading", { name: "Editar despesa" })).toBeVisible();
      await expect(page.getByRole("note")).toHaveCount(0);
      await page.getByText("Vou pagar aos poucos", { exact: true }).click();
      await expect(page.getByRole("note")).toContainText("Esta despesa está marcada como paga.");
    } finally {
      await owner.dispose();
    }
  });
});
