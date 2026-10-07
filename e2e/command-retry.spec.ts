import { existsSync, mkdirSync, unlinkSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { dirname, resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { createLocalE2EUser } from "./local-supabase";
import { deleteLocalBudgetFixtures, deleteLocalFinancialFixtures } from "../tests/helpers/local-cleanup";

async function signIn(page: Page, email: string, password: string) {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
}

test.describe("retry after a committed financial command loses its response", () => {
  test.skip(process.env.CONSTRULINK_E2E_CONFIG !== "valid", "requires isolated local Supabase and real Auth");

  test("retries a lost R$ 20 response with the same key and creates only R$ 30 total", async ({ page }) => {
    const owner = await createLocalE2EUser();
    let workId: string | undefined;
    let faultFile: string | undefined;
    try {
      await signIn(page, owner.email, owner.password);
      await page.getByLabel("Nome da obra").fill(`Obra retry ${randomUUID()}`);
      await page.getByRole("button", { name: "Criar obra" }).click();
      await expect(page.getByRole("heading", { name: /Obra retry/ })).toBeVisible();
      workId = new URL(page.url()).pathname.split("/").at(-1);
      expect(workId).toMatch(/^[0-9a-f-]{36}$/i);
      faultFile = resolve(process.cwd(), ".next", "cache", `construlink-e2e-command-fault-${workId}.json`);

      const account = await owner.client.from("financial_accounts").insert({
        work_id: workId!, name: "Conta de teste do retry", account_type: "checking",
      }).select("id").single();
      if (account.error || !account.data) throw account.error ?? new Error("Test account was not created.");

      await page.goto(`/obras/${workId}/financeiro/contas`);
      const form = page.locator("form.finance-form").filter({ has: page.getByLabel("Origem dos recursos") });
      const idempotencyInput = form.locator('input[name="idempotencyKey"]');
      const firstKey = await idempotencyInput.inputValue();
      await page.getByLabel("Origem dos recursos").fill("Primeiro aporte");
      await page.getByLabel("Valor (R$)").fill("10,00");
      await page.getByLabel("Conta de entrada").selectOption(account.data.id);
      await page.getByRole("button", { name: "Registrar aporte" }).click();
      await expect(page.getByRole("status")).toHaveText("Aporte registrado como entrada de caixa, sem ser tratado como receita da obra.");

      const secondKey = await idempotencyInput.inputValue();
      expect(secondKey).not.toBe(firstKey);
      await page.getByLabel("Origem dos recursos").fill("Segundo aporte");
      await page.getByLabel("Valor (R$)").fill("20,00");
      await page.getByLabel("Conta de entrada").selectOption(account.data.id);
      mkdirSync(dirname(faultFile), { recursive: true });
      writeFileSync(faultFile, JSON.stringify({ workId, commandType: "fund", amountCents: "2000" }), { flag: "wx" });
      const submitButton = page.getByRole("button", { name: "Registrar aporte" });
      await submitButton.click();
      await expect(submitButton).toBeEnabled();
      await expect(form.locator("p.finance-error[role=alert]")).toHaveText("Não foi possível salvar. Revise os dados e tente novamente.");

      const committedSecondRequest = await owner.client.from("command_requests")
        .select("id,finance_event_id,idempotency_key")
        .eq("work_id", workId!).eq("idempotency_key", secondKey).single();
      if (committedSecondRequest.error || !committedSecondRequest.data) {
        throw committedSecondRequest.error ?? new Error("The second command did not commit before its response was lost.");
      }

      const retryKey = await idempotencyInput.inputValue();
      expect(retryKey).toBe(secondKey);
      await page.getByLabel("Origem dos recursos").fill("Segundo aporte");
      await page.getByLabel("Valor (R$)").fill("20,00");
      await page.getByLabel("Conta de entrada").selectOption(account.data.id);
      await page.getByRole("button", { name: "Registrar aporte" }).click();
      await expect(page.getByRole("status")).toHaveText("Aporte registrado como entrada de caixa, sem ser tratado como receita da obra.");
      expect(retryKey).toBe(secondKey);

      const requestsAfterRetry = await owner.client.from("command_requests")
        .select("id,idempotency_key,finance_event_id").eq("work_id", workId!);
      const cashAfterRetry = await owner.client.from("cash_entries").select("amount_cents")
        .eq("work_id", workId!);
      expect(requestsAfterRetry.error ?? cashAfterRetry.error).toBeNull();
      expect(requestsAfterRetry.data).toHaveLength(2);
      expect(cashAfterRetry.data).toHaveLength(2);
      expect(cashAfterRetry.data?.reduce((sum, row) => sum + BigInt(row.amount_cents), BigInt(0))).toBe(BigInt(3000));

      const keyForNewOperation = await idempotencyInput.inputValue();
      expect(keyForNewOperation).not.toBe(secondKey);
      await page.getByLabel("Origem dos recursos").fill("Novo aporte");
      await page.getByLabel("Valor (R$)").fill("5,00");
      await page.getByLabel("Conta de entrada").selectOption(account.data.id);
      await page.getByRole("button", { name: "Registrar aporte" }).click();
      await expect(page.getByRole("status")).toHaveText("Aporte registrado como entrada de caixa, sem ser tratado como receita da obra.");
      await expect(idempotencyInput).not.toHaveValue(keyForNewOperation);

      const keyForDoubleSubmit = await idempotencyInput.inputValue();
      await page.getByLabel("Origem dos recursos").fill("Aporte com clique duplo");
      await page.getByLabel("Valor (R$)").fill("7,00");
      await page.getByLabel("Conta de entrada").selectOption(account.data.id);
      await submitButton.dblclick();
      await expect(page.getByRole("status")).toHaveText("Aporte registrado como entrada de caixa, sem ser tratado como receita da obra.");
      await expect(idempotencyInput).not.toHaveValue(keyForDoubleSubmit);
      const cashAfterDoubleSubmit = await owner.client.from("cash_entries").select("amount_cents").eq("work_id", workId!);
      expect(cashAfterDoubleSubmit.error).toBeNull();
      expect(cashAfterDoubleSubmit.data).toHaveLength(4);
      expect(cashAfterDoubleSubmit.data?.reduce((sum, row) => sum + BigInt(row.amount_cents), BigInt(0))).toBe(BigInt(4200));

      const currentKey = await idempotencyInput.inputValue();
      await page.getByLabel("Origem dos recursos").fill("Aporte inválido");
      await page.getByLabel("Valor (R$)").fill("0,00");
      await page.getByLabel("Conta de entrada").selectOption(account.data.id);
      await page.getByRole("button", { name: "Registrar aporte" }).click();
      await expect(form.locator("p.finance-error[role=alert]")).toHaveText("Informe origem, conta, data e aporte válidos.");
      expect(await idempotencyInput.inputValue()).toBe(currentKey);

      const finalCash = await owner.client.from("cash_entries").select("amount_cents").eq("work_id", workId!);
      expect(finalCash.error).toBeNull();
      expect(finalCash.data).toHaveLength(4);
      expect(finalCash.data?.reduce((sum, row) => sum + BigInt(row.amount_cents), BigInt(0))).toBe(BigInt(4200));
    } finally {
      if (faultFile && existsSync(faultFile)) unlinkSync(faultFile);
      if (workId) {
        deleteLocalFinancialFixtures([workId]);
        deleteLocalBudgetFixtures([workId]);
      }
      await owner.dispose();
    }
  });
});
