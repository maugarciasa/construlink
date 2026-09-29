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

test.describe("detail and auditable financial correction", () => {
  test.skip(process.env.CONSTRULINK_E2E_CONFIG !== "valid", "requires isolated local Supabase and real Auth session");

  test("opens an event detail and reverses only part of a cash payment without undoing cost", async ({ page }) => {
    const owner = await createLocalE2EUser();
    let workId: string | undefined;
    try {
      await signIn(page, owner.email, owner.password);
      await page.getByLabel("Nome da obra").fill(`Obra de correção ${randomUUID()}`);
      await page.getByRole("button", { name: "Criar obra" }).click();
      await expect(page.getByRole("heading", { name: /Obra de correção/ })).toBeVisible();
      await expect(page).toHaveURL(/\/obras\/[0-9a-f-]{36}$/i);
      workId = new URL(page.url()).pathname.split("/").at(-1);
      expect(workId).toMatch(/^[0-9a-f-]{36}$/i);
      const asOf = await getWorkToday(owner.client, workId!);

      const category = await owner.client.from("categories").select("id").eq("work_id", workId!).limit(1).single();
      if (category.error) throw category.error;
      const scope = await owner.client.from("scope_items").insert({
        work_id: workId!, name: "Instalação elétrica", item_type: "service", cost_domain: "construction",
        category_id: category.data.id, unit: "serviço",
      }).select("id").single();
      if (scope.error) throw scope.error;

      await page.goto(`/obras/${workId}/financeiro/contas`);
      await page.getByLabel("Nome da conta").fill("Conta de teste");
      await page.getByRole("button", { name: "Cadastrar conta" }).click();
      await expect(page.getByRole("status")).toHaveText("Conta financeira cadastrada.");
      const account = await owner.client.from("financial_accounts").select("id").eq("work_id", workId!).single();
      if (account.error) throw account.error;
      await page.goto(`/obras/${workId}/financeiro/contas`);
      await page.getByLabel("Origem dos recursos").fill("Reserva própria");
      await page.getByLabel("Valor (R$)").fill("100,00");
      await page.getByLabel("Conta de entrada").selectOption(account.data.id);
      await page.getByRole("button", { name: "Registrar aporte" }).click();

      await page.goto(`/obras/${workId}/financeiro/novo`);
      await page.getByLabel("Descrição").fill("Serviço elétrico");
      await page.getByLabel("Item do orçamento").selectOption(scope.data.id);
      await page.getByLabel("Fornecedor ou profissional").selectOption("__new");
      await page.getByLabel("Novo fornecedor ou profissional").fill("Eletricista de teste");
      await page.getByLabel("Preço unitário (R$)").fill("50,00");
      await page.getByLabel("Primeiro vencimento").fill("2099-01-01");
      await page.getByLabel("Registrar pagamento integral agora").check();
      await page.getByLabel("Conta de saída").selectOption(account.data.id);
      await page.getByRole("button", { name: "Registrar despesa" }).click();
      await expect(page.getByRole("status")).toHaveText("Despesa registrada no histórico financeiro.");

      const activity = await owner.client.rpc("financial_activity", {
        p_work_id: workId!, p_from: null, p_to: null, p_counterparty_id: null,
        p_category_id: null, p_stage_id: null, p_environment_id: null, p_limit: 100, p_offset: 0,
      });
      if (activity.error) throw activity.error;
      const expense = (activity.data as Array<{ eventId: string; type: string; description: string }>).find(
        (row) => row.type === "record_expense" && row.description === "Serviço elétrico",
      );
      expect(expense).toBeDefined();

      await page.goto(`/obras/${workId}/financeiro?visao=historico`);
      await page.locator(`a[href="/obras/${workId}/financeiro/eventos/${expense!.eventId}"]`).click();
      await expect(page.getByRole("heading", { name: "Detalhe da movimentação" })).toBeVisible();
      await expect(page.getByText("Parte da saída de caixa foi estornada; o custo reconhecido permanece.")).toHaveCount(0);
      await page.getByText("Estornar pagamento desta parcela").click();
      await page.getByLabel("Valor do estorno (R$)").fill("10,00");
      await page.getByLabel("Motivo do estorno").fill("Ajuste parcial conferido");
      await page.getByRole("button", { name: "Registrar estorno" }).click();
      await expect(page.getByRole("status")).toContainText("Estorno registrado");

      const summary = await owner.client.rpc("financial_summary", { p_work_id: workId, p_as_of: asOf });
      if (summary.error) throw summary.error;
      expect(summary.data).toMatchObject({ recognized: { construction: "5000" }, paidCents: "4000", payableCents: "1000" });
      await expect(page.getByText("Parte da saída de caixa foi estornada; o custo reconhecido permanece.")).toBeVisible();

      const reversalDisclosure = page.locator("details.finance-payment-details").first();
      const reversalIsOpen = await reversalDisclosure.evaluate((element) => (element as HTMLDetailsElement).open);
      if (!reversalIsOpen) await reversalDisclosure.locator("summary").click();
      await expect(page.getByText("Máximo reversível: R$ 40,00")).toBeVisible();
      await page.getByLabel("Valor do estorno (R$)").fill("40,00");
      await page.getByLabel("Motivo do estorno").fill("Restante do pagamento devolvido");
      await page.getByRole("button", { name: "Registrar estorno" }).click();
      await expect(page.getByRole("status")).toContainText("Estorno registrado");
      await expect(page.getByText("A saída de caixa foi totalmente estornada; o custo reconhecido permanece.")).toBeVisible();

      const fullyReversedSummary = await owner.client.rpc("financial_summary", { p_work_id: workId, p_as_of: asOf });
      if (fullyReversedSummary.error) throw fullyReversedSummary.error;
      expect(fullyReversedSummary.data).toMatchObject({ recognized: { construction: "5000" }, paidCents: "0", payableCents: "5000" });
    } finally {
      if (workId) {
        deleteLocalFinancialFixtures([workId]);
        deleteLocalBudgetFixtures([workId]);
      }
      await owner.dispose();
    }
  });
});
