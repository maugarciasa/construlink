import { afterEach, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { executeFinancialCommand } from "../../src/modules/finance/commands";
import { fetchFinancialAccounts, fetchFinancialActivity, fetchFinancialPayables } from "../../src/modules/finance/activity";
import type { Scenario } from "../helpers/scenario";
import { createScenario } from "../helpers/scenario";
import { deleteLocalBudgetFixtures, deleteLocalFinancialFixtures } from "../helpers/local-cleanup";

describe("authenticated finance activity read models", () => {
  let scenario: Scenario | undefined;

  afterEach(async () => {
    if (scenario) {
      deleteLocalFinancialFixtures([scenario.workA]);
      deleteLocalBudgetFixtures([scenario.workA]);
      await scenario.cleanup();
    }
    scenario = undefined;
  });

  it("keeps exact installment, cost, payment, cash and owner totals through filters", async () => {
    scenario = await createScenario();
    const category = await scenario.userA.client.from("categories")
      .insert({ work_id: scenario.workA, name: "Materiais de teste" }).select("id").single();
    if (category.error) throw category.error;
    const stage = await scenario.userA.client.from("stages")
      .insert({ work_id: scenario.workA, name: "Estrutura" }).select("id").single();
    if (stage.error) throw stage.error;
    const environment = await scenario.userA.client.from("environments")
      .insert({ work_id: scenario.workA, name: "Sala" }).select("id").single();
    if (environment.error) throw environment.error;
    const scope = await scenario.userA.client.from("scope_items").insert({
      work_id: scenario.workA, name: "Bloco", item_type: "material", category_id: category.data.id,
      stage_id: stage.data.id, environment_id: environment.data.id, unit: "un",
    }).select("id").single();
    if (scope.error) throw scope.error;
    const counterparty = await scenario.userA.client.from("counterparties")
      .insert({ work_id: scenario.workA, name: "Fornecedor de teste" }).select("id").single();
    if (counterparty.error) throw counterparty.error;
    const account = await scenario.userA.client.from("financial_accounts")
      .insert({ work_id: scenario.workA, name: "Conta da obra", account_type: "checking" }).select("id").single();
    if (account.error) throw account.error;

    await executeFinancialCommand(scenario.userA.client, scenario.workA, randomUUID(), {
      version: 1, type: "fund", occurredOn: "2026-09-28", accountId: account.data.id,
      amount: "10000", sourceName: "Recursos próprios", sourceType: "own",
    });
    const expense = await executeFinancialCommand(scenario.userA.client, scenario.workA, randomUUID(), {
      version: 1,
      type: "record_expense",
      occurredOn: "2026-09-28",
      counterpartyId: counterparty.data.id,
      description: "Compra de blocos",
      totalAmountCents: "5001",
      items: [{ scopeItemId: scope.data.id, quantity: "2", unitPrice: "25.005000", recognizedQuantity: "2" }],
      installments: [{ dueOn: "2099-01-28", amount: "2500" }, { dueOn: "2099-02-28", amount: "2501" }],
    });
    if (expense.type !== "record_expense") throw new Error("Expected the expense command result");
    const installments = await scenario.userA.client.from("installments").select("id,installment_number")
      .eq("work_id", scenario.workA).eq("obligation_id", expense.obligationId).order("installment_number");
    if (installments.error || installments.data?.length !== 2) throw installments.error ?? new Error("Expected two installments");
    await executeFinancialCommand(scenario.userA.client, scenario.workA, randomUUID(), {
      version: 1, type: "pay", occurredOn: "2026-09-28", sourceKind: "cash", accountId: account.data.id,
      counterpartyId: counterparty.data.id, amount: "1000",
      allocations: [{ installmentId: installments.data[0].id, amount: "1000" }],
    });

    const payables = await fetchFinancialPayables(scenario.userA.client, scenario.workA, {
      counterpartyId: counterparty.data.id, status: "open", limit: "10",
    });
    expect(payables.map(({ remainingCents }) => remainingCents)).toEqual(["1500", "2501"]);
    const activity = await fetchFinancialActivity(scenario.userA.client, scenario.workA, {
      categoryId: category.data.id, stageId: stage.data.id, environmentId: environment.data.id,
    });
    expect(activity).toHaveLength(2);
    expect(activity.find(({ type }) => type === "record_expense")).toMatchObject({
      commitmentCents: "5001", recognizedCents: "5001", paidCents: "0", cashCents: "0",
    });
    expect(activity.find(({ type }) => type === "pay")).toMatchObject({
      commitmentCents: "0", recognizedCents: "0", paidCents: "1000", cashCents: "-1000",
    });
    expect(await fetchFinancialAccounts(scenario.userA.client, scenario.workA)).toMatchObject([{ balanceCents: "9000" }]);
    await expect(fetchFinancialActivity(scenario.userB.client, scenario.workA)).rejects.toMatchObject({ code: "42501" });
  });
});
