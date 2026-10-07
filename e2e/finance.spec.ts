import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { createLocalE2EUser, getWorkToday } from "./local-supabase";
import { deleteLocalBudgetFixtures, deleteLocalFinancialFixtures } from "../tests/helpers/local-cleanup";

async function signIn(page: Page, email: string, password: string) {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
}

test.describe("fluxos financeiros diários", () => {
  test.skip(process.env.CONSTRULINK_E2E_CONFIG !== "valid", "requer Supabase local e sessão Auth real");

  test("registra despesa parcelada, aceita pagamento parcial e preserva o custo após recarregar", async ({ page }) => {
    const owner = await createLocalE2EUser();
    let workId: string | undefined;
    try {
      await signIn(page, owner.email, owner.password);
      await page.getByLabel("Nome da obra").fill(`Obra financeira ${randomUUID()}`);
      await page.getByRole("button", { name: "Criar obra" }).click();
      await expect(page.getByRole("heading", { name: /Obra financeira/ })).toBeVisible();
      await expect(page).toHaveURL(/\/obras\/[0-9a-f-]{36}$/i);
      workId = new URL(page.url()).pathname.split("/").at(-1);
      expect(workId).toMatch(/^[0-9a-f-]{36}$/i);
      const asOf = await getWorkToday(owner.client, workId!);

      const { data: category, error: categoryError } = await owner.client.from("categories")
        .select("id").eq("work_id", workId).limit(1).single();
      if (categoryError || !category) throw categoryError ?? new Error("No initial cost category exists");
      const scope = await owner.client.from("scope_items").insert({
        work_id: workId, name: "Bloco estrutural", item_type: "material", category_id: category.id, unit: "un",
      }).select("id").single();
      if (scope.error) throw scope.error;

      await page.goto(`/obras/${workId}/financeiro/contas`);
      await page.getByLabel("Nome da conta").fill("Conta da construção");
      await page.getByRole("button", { name: "Cadastrar conta" }).click();
      await expect(page.getByRole("status")).toHaveText("Conta financeira cadastrada.");
      const account = await owner.client.from("financial_accounts").select("id")
        .eq("work_id", workId).eq("name", "Conta da construção").single();
      if (account.error || !account.data) throw account.error ?? new Error("Financial account not found");

      await page.goto(`/obras/${workId}/financeiro/contas`);
      const fundingKeyBeforeSuccess = await page.locator("form.finance-form")
        .filter({ has: page.getByLabel("Origem dos recursos") })
        .locator('input[name="idempotencyKey"]').inputValue();
      await page.getByLabel("Origem dos recursos").fill("Reserva própria");
      await page.getByLabel("Valor (R$)").fill("100,00");
      await page.getByLabel("Conta de entrada").selectOption(account.data.id);
      await page.getByRole("button", { name: "Registrar aporte" }).click();
      await expect(page.getByRole("status")).toHaveText("Aporte registrado como entrada de caixa, sem ser tratado como receita da obra.");
      await expect(page.locator("form.finance-form")
        .filter({ has: page.getByLabel("Origem dos recursos") })
        .locator('input[name="idempotencyKey"]')).not.toHaveValue(fundingKeyBeforeSuccess);

      await page.goto(`/obras/${workId}/financeiro/novo`);
      await page.getByLabel("Descrição").fill("Compra de blocos estruturais");
      await page.getByLabel("Item do orçamento").selectOption(scope.data.id);
      await page.getByLabel("Fornecedor ou profissional").selectOption("__new");
      await page.getByLabel("Novo fornecedor ou profissional").fill("Loja de materiais");
      await page.getByLabel("Quantidade (unidade do item)").fill("2");
      await page.getByLabel("Preço unitário (R$)").fill("25,005");
      await expect(page.getByText("R$ 50,01")).toBeVisible();
      await page.getByLabel("Primeiro vencimento").fill("2099-01-28");
      await page.getByLabel("Quantidade de parcelas").fill("2");
      await page.getByRole("button", { name: "Registrar despesa" }).click();
      await expect(page.getByRole("status")).toHaveText("Despesa registrada no histórico financeiro.");

      await page.goto(`/obras/${workId}/financeiro?visao=contas`);
      await expect(page.getByRole("heading", { name: "Contas a pagar" })).toBeVisible();
      await page.getByRole("row", { name: /Loja de materiais/ }).first().getByText("Registrar pagamento parcial ou integral").click();
      const firstPayment = page.locator("details[open]").first();
      await firstPayment.getByLabel(/Valor do pagamento/).fill("10,00");
      await firstPayment.getByLabel(/Conta$/).selectOption(account.data.id);
      await firstPayment.getByRole("button", { name: "Confirmar pagamento" }).click();
      await expect(firstPayment.getByRole("status")).toHaveText("Pagamento registrado. O custo reconhecido não foi lançado novamente.");
      await page.reload();
      await expect(page.getByText("R$ 15,01", { exact: true })).toBeVisible();
      await expect(page.getByText("R$ 25,01", { exact: true })).toBeVisible();

      const snapshot = await owner.client.rpc("financial_summary", { p_work_id: workId, p_as_of: asOf });
      if (snapshot.error) throw snapshot.error;
      expect(snapshot.data).toMatchObject({
        recognized: { construction: "5001" },
        payableCents: "4001",
        paidCents: "1000",
      });
    } finally {
      if (workId) {
        deleteLocalFinancialFixtures([workId]);
        deleteLocalBudgetFixtures([workId]);
      }
      await owner.dispose();
    }
  });
});
