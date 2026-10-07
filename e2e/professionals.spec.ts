import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { createLocalE2EUser } from "./local-supabase";
import { deleteLocalBudgetFixtures, deleteLocalFinancialFixtures } from "../tests/helpers/local-cleanup";
import { cleanupLocalProfessionalRows } from "../tests/helpers/professional-cleanup";

async function signIn(page: Page, email: string, password: string) {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
}

function todayInSaoPaulo() {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(new Date());
}

test.describe("contratos profissionais", () => {
  test.skip(process.env.CONSTRULINK_E2E_CONFIG !== "valid", "requer Supabase local e sessão Auth real");

  test("aprova uma medição sem duplicar o custo e preserva o histórico após recarregar", async ({ page }) => {
    test.setTimeout(60_000);
    const owner = await createLocalE2EUser();
    let workId: string | undefined;
    try {
      await signIn(page, owner.email, owner.password);
      await page.getByLabel("Nome da obra").fill(`Obra profissionais ${randomUUID()}`);
      await page.getByRole("button", { name: "Criar obra" }).click();
      await expect(page.getByRole("heading", { name: /Obra profissionais/ })).toBeVisible();
      await expect(page).toHaveURL(/\/obras\/[0-9a-f-]{36}$/i);
      workId = new URL(page.url()).pathname.split("/").at(-1);
      expect(workId).toMatch(/^[0-9a-f-]{36}$/i);

      const category = await owner.client.from("categories").select("id").eq("work_id", workId).limit(1).single();
      if (category.error || !category.data) throw category.error ?? new Error("Initial category not found");
      const scope = await owner.client.from("scope_items").insert({
        work_id: workId, name: "Assentamento de teste", item_type: "labor", cost_domain: "construction",
        category_id: category.data.id, unit: "m2",
      }).select("id").single();
      if (scope.error) throw scope.error;

      await page.goto(`/obras/${workId}/financeiro/contas`);
      await page.getByLabel("Nome da conta").fill("Conta do profissional");
      await page.getByRole("button", { name: "Cadastrar conta" }).click();
      await expect(page.getByRole("status")).toHaveText("Conta financeira cadastrada.");
      const account = await owner.client.from("financial_accounts").select("id")
        .eq("work_id", workId).eq("name", "Conta do profissional").single();
      if (account.error || !account.data) throw account.error ?? new Error("Financial account not found");

      await page.goto(`/obras/${workId}/financeiro/contas`);
      await page.getByLabel("Origem dos recursos").fill("Reserva própria");
      await page.getByLabel("Valor (R$)").fill("100,00");
      await page.getByLabel("Conta de entrada").selectOption(account.data.id);
      await page.getByRole("button", { name: "Registrar aporte" }).click();
      await expect(page.getByRole("status")).toHaveText("Aporte registrado como entrada de caixa, sem ser tratado como receita da obra.");

      await page.goto(`/obras/${workId}/profissionais`);
      await page.getByLabel("Nome").fill("Profissional E2E");
      await page.getByLabel("Especialidade").fill("Pedreiro");
      await page.getByLabel("Item do orçamento").selectOption(scope.data.id);
      await page.getByLabel("Quantidade").fill("2");
      await page.getByLabel("Preço unitário (R$)").fill("10.00");
      await page.getByRole("button", { name: "Criar profissional e contrato" }).click();
      await expect(page.getByText("Contrato salvo em nova versão.")).toBeVisible();
      const createdContract = await owner.client.from("professional_contracts").select("id,counterparty_id")
        .eq("work_id", workId).single();
      if (createdContract.error || !createdContract.data) throw createdContract.error ?? new Error("Professional contract not found");
      await page.reload();

      const contract = page.locator(".professional-contract").filter({ has: page.getByRole("heading", { name: "Profissional E2E" }) });
      await contract.getByText("Medições, diárias e pagamentos").click();
      await contract.getByLabel("Quantidade aceita: Assentamento de teste").fill("1");
      await contract.getByRole("button", { name: "Salvar rascunho" }).click();
      await expect(contract.getByText("Medição salva como rascunho.")).toBeVisible();
      await expect(contract.getByText("Ainda sem custo")).toBeVisible();
      await contract.getByRole("button", { name: "Aprovar medição" }).click();
      await expect.poll(async () => {
        const overview = await owner.client.rpc("professional_overview", { p_work_id: workId });
        if (overview.error) throw overview.error;
        const measurements = overview.data?.measurements as Array<{ status: string }> | undefined;
        return measurements?.[0]?.status ?? null;
      }, { timeout: 10_000 }).toBe("approved");
      await page.reload();

      const persistedContract = page.locator(".professional-contract").filter({ has: page.getByRole("heading", { name: "Profissional E2E" }) });
      const measurementSummary = persistedContract.getByText("Medições, diárias e pagamentos", { exact: true });
      const measurementDetails = measurementSummary.locator("xpath=..");
      if (!(await measurementDetails.evaluate((element) => (element as HTMLDetailsElement).open))) {
        await measurementSummary.click();
      }
      await expect(persistedContract.getByText("Aprovada", { exact: true })).toBeVisible();
      const summaryAfterApproval = await owner.client.rpc("financial_summary", { p_work_id: workId, p_as_of: todayInSaoPaulo() });
      if (summaryAfterApproval.error) throw summaryAfterApproval.error;
      expect(summaryAfterApproval.data).toMatchObject({
        recognized: { construction: "1000" },
        payableCents: "1000",
        paidCents: "0",
      });
      const installment = await owner.client.from("installments").select("id").eq("work_id", workId).single();
      if (installment.error || !installment.data) throw installment.error ?? new Error("Professional installment not found");

      await page.goto(`/obras/${workId}/financeiro?visao=contas&counterpartyId=${createdContract.data.counterparty_id}`);
      const payableRow = page.getByRole("row", { name: /Profissional E2E/ });
      await expect(payableRow).toBeVisible();
      await payableRow.getByText("Registrar pagamento parcial ou integral").click();
      const paymentForm = payableRow.locator("details.finance-payment-details");
      await paymentForm.getByLabel("Valor do pagamento").fill("2,00");
      await paymentForm.getByLabel("Conta").selectOption(account.data.id);
      await paymentForm.getByRole("button", { name: "Confirmar pagamento" }).click();
      await expect(paymentForm.getByRole("status")).toHaveText("Pagamento registrado. O custo reconhecido não foi lançado novamente.");

      await page.goto(`/obras/${workId}/profissionais`);
      const activeContract = page.locator(".professional-contract").filter({ has: page.getByRole("heading", { name: "Profissional E2E" }) });
      const advanceSummary = activeContract.getByText("Medições, diárias e pagamentos", { exact: true });
      const advanceSection = advanceSummary.locator("xpath=..");
      if (!(await advanceSection.evaluate((element) => (element as HTMLDetailsElement).open))) await advanceSummary.click();
      const advanceForm = advanceSection.locator("form:has(select[name='accountId'])");
      await advanceForm.getByLabel("Conta de saída").selectOption(account.data.id);
      await advanceForm.getByLabel("Valor do adiantamento").fill("3,00");
      await advanceForm.getByLabel("Data", { exact: true }).fill(todayInSaoPaulo());
      await advanceForm.getByLabel("Motivo", { exact: true }).fill("Adiantamento parcial E2E");
      await advanceForm.getByRole("button", { name: "Registrar adiantamento" }).click();
      await expect(activeContract.getByText("Adiantamento registrado no caixa como crédito do profissional.")).toBeVisible();
      await page.reload();

      const creditContract = page.locator(".professional-contract").filter({ has: page.getByRole("heading", { name: "Profissional E2E" }) });
      const paymentDetails = creditContract.getByText("Medições, diárias e pagamentos", { exact: true });
      const paymentSection = paymentDetails.locator("xpath=..");
      if (!(await paymentSection.evaluate((element) => (element as HTMLDetailsElement).open))) {
        await paymentDetails.click();
      }
      const creditForm = paymentSection.locator("form:has(select[name='creditEffectId'])");
      await creditForm.getByLabel("Crédito livre").selectOption({ index: 1 });
      await creditForm.getByLabel("Parcela").selectOption({ index: 1 });
      await creditForm.getByLabel("Valor a aplicar").fill("3,00");
      await creditForm.getByLabel("Data", { exact: true }).fill(todayInSaoPaulo());
      await creditForm.getByRole("button", { name: "Aplicar crédito" }).click();
      await expect.poll(async () => {
        const result = await owner.client.from("payment_allocations").select("amount_cents")
          .eq("work_id", workId).eq("installment_id", installment.data.id);
        if (result.error) throw result.error;
        return result.data.reduce((sum, row) => sum + BigInt(String(row.amount_cents)), BigInt(0)).toString();
      }, { timeout: 10_000 }).toBe("500");
      await expect(creditContract.getByRole("button", { name: "Aplicar crédito" })).toBeHidden();

      const allocations = await owner.client.from("payment_allocations")
        .select("payment_id,credit_effect_id,amount_cents")
        .eq("work_id", workId).eq("installment_id", installment.data.id);
      if (allocations.error) throw allocations.error;
      const allocationTotal = (rows: typeof allocations.data) => (rows ?? [])
        .reduce((sum, row) => sum + BigInt(String(row.amount_cents)), BigInt(0)).toString();
      expect(allocationTotal(allocations.data)).toBe("500");
      expect(allocationTotal((allocations.data ?? []).filter((row) => row.payment_id !== null))).toBe("200");
      expect(allocationTotal((allocations.data ?? []).filter((row) => row.credit_effect_id !== null))).toBe("300");

      const overviewAfterCredit = await owner.client.rpc("professional_overview", { p_work_id: workId });
      if (overviewAfterCredit.error) throw overviewAfterCredit.error;
      const overviewData = overviewAfterCredit.data as { payables?: Array<{ installmentId: string; settledCents: string; remainingCents: string }> } | null;
      expect(overviewData?.payables?.find((row) => row.installmentId === installment.data.id)).toMatchObject({
        settledCents: "500",
        remainingCents: "500",
      });

      const summary = await owner.client.rpc("financial_summary", { p_work_id: workId, p_as_of: todayInSaoPaulo() });
      if (summary.error) throw summary.error;
      expect(summary.data).toMatchObject({
        recognized: { construction: "1000" },
        payableCents: "500",
        paidCents: "200",
        creditedCents: "300",
        cashBalanceCents: "9500",
      });

      await page.reload();

      const persistedFinalContract = page.locator(".professional-contract").filter({ has: page.getByRole("heading", { name: "Profissional E2E" }) });
      const metric = (label: string) => persistedFinalContract.locator(".professional-metrics > div").filter({ hasText: label }).locator("strong");
      await expect(metric("Valor contratado nesta versão")).toHaveText("R$ 20,00");
      await expect(metric("Custo aceito")).toHaveText("R$ 10,00");
      await expect(metric("Saldo de escopo")).toHaveText("R$ 10,00");
      await expect(metric("Em aberto a pagar")).toHaveText("R$ 5,00");
      await expect(metric("Parcelas liquidadas")).toHaveText("R$ 5,00");
      await expect(metric("Adiantado em caixa")).toHaveText("R$ 3,00");
      await expect(metric("Crédito disponível")).toHaveText("R$ 0,00");
    } finally {
      if (workId) {
        cleanupLocalProfessionalRows(workId);
        deleteLocalFinancialFixtures([workId]);
        deleteLocalBudgetFixtures([workId]);
      }
      await owner.dispose();
    }
  });
});
