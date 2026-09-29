import { afterEach, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { executeFinancialCommand } from "../../src/modules/finance/commands";
import type { Scenario } from "../helpers/scenario";
import { createScenario } from "../helpers/scenario";
import { deleteLocalBudgetFixtures, deleteLocalFinancialFixtures } from "../helpers/local-cleanup";

type CostDimensionRpc = {
  rpc(name: "financial_cost_dimensions", args: {
    p_work_id: string;
    p_from: string | null;
    p_to: string | null;
    p_counterparty_id: string | null;
    p_category_id: string | null;
    p_stage_id: string | null;
    p_environment_id: string | null;
  }): Promise<{ data: unknown; error: { code?: string; message?: string } | null }>;
};

describe("recognized construction cost dimensions", () => {
  let scenario: Scenario | undefined;

  afterEach(async () => {
    if (scenario) {
      deleteLocalFinancialFixtures([scenario.workA]);
      deleteLocalBudgetFixtures([scenario.workA]);
      await scenario.cleanup();
    }
    scenario = undefined;
  });

  it("allocates each recognition line once by stage and environment, including unclassified costs", async () => {
    scenario = await createScenario();
    const user = scenario.userA.client;
    const add = async <T,>(pending: PromiseLike<unknown>) => {
      const result = await pending as { data: T | null; error: { message: string } | null };
      if (result.error || result.data === null) throw result.error ?? new Error("Expected fixture row");
      return result.data;
    };
    const category = await add<{ id: string }>(user.from("categories").insert({ work_id: scenario.workA, name: "Materiais dimensões" }).select("id").single());
    const stageA = await add<{ id: string }>(user.from("stages").insert({ work_id: scenario.workA, name: "Fundação" }).select("id").single());
    const stageB = await add<{ id: string }>(user.from("stages").insert({ work_id: scenario.workA, name: "Alvenaria" }).select("id").single());
    const environment = await add<{ id: string }>(user.from("environments").insert({ work_id: scenario.workA, name: "Sala" }).select("id").single());
    const scopes = await add<{ id: string; name: string }[]>(user.from("scope_items").insert([
      { work_id: scenario.workA, name: "Item A", item_type: "material", category_id: category.id, stage_id: stageA.id, environment_id: environment.id, unit: "un" },
      { work_id: scenario.workA, name: "Item B", item_type: "material", category_id: category.id, stage_id: stageB.id, environment_id: environment.id, unit: "un" },
      { work_id: scenario.workA, name: "Item sem etapa", item_type: "material", category_id: category.id, unit: "un" },
    ]).select("id,name"));
    const counterparty = await add<{ id: string }>(user.from("counterparties").insert({ work_id: scenario.workA, name: "Fornecedor dimensões" }).select("id").single());
    const account = await add<{ id: string }>(user.from("financial_accounts").insert({ work_id: scenario.workA, name: "Conta dimensões", account_type: "checking" }).select("id").single());
    await executeFinancialCommand(user, scenario.workA, randomUUID(), {
      version: 1, type: "fund", occurredOn: "2026-09-28", accountId: account.id,
      amount: "10000", sourceName: "Recursos próprios", sourceType: "own",
    });

    const expense = await executeFinancialCommand(user, scenario.workA, randomUUID(), {
      version: 1,
      type: "record_expense",
      occurredOn: "2026-09-28",
      counterpartyId: counterparty.id,
      description: "Compra com três itens",
      totalAmountCents: "6000",
      items: [
        { scopeItemId: scopes[0].id, quantity: "1", unitPrice: "10", recognizedQuantity: "1" },
        { scopeItemId: scopes[1].id, quantity: "1", unitPrice: "20", recognizedQuantity: "1" },
        { scopeItemId: scopes[2].id, quantity: "1", unitPrice: "30", recognizedQuantity: "1" },
      ],
      installments: [{ dueOn: "2099-01-01", amount: "6000" }],
    });
    if (expense.type !== "record_expense") throw new Error("Expected recorded expense");
    const installment = await add<{ id: string }>(user.from("installments").select("id").eq("work_id", scenario.workA).eq("obligation_id", expense.obligationId).single());

    const rpc = user as unknown as CostDimensionRpc;
    const read = async () => {
      const { data, error } = await rpc.rpc("financial_cost_dimensions", {
        p_work_id: scenario!.workA, p_from: null, p_to: null, p_counterparty_id: null,
        p_category_id: null, p_stage_id: null, p_environment_id: null,
      });
      if (error) throw error;
      return data;
    };
    const expected = {
      stages: [
        { id: null, name: "Sem etapa", recognizedCents: "3000" },
        { id: stageB.id, name: "Alvenaria", recognizedCents: "2000" },
        { id: stageA.id, name: "Fundação", recognizedCents: "1000" },
      ],
      environments: [
        { id: environment.id, name: "Sala", recognizedCents: "3000" },
        { id: null, name: "Sem ambiente", recognizedCents: "3000" },
      ],
    };
    expect(await read()).toEqual(expected);
    const scoped = await rpc.rpc("financial_cost_dimensions", {
      p_work_id: scenario.workA, p_from: "2026-09-28", p_to: "2026-09-28", p_counterparty_id: null,
      p_category_id: category.id, p_stage_id: stageA.id, p_environment_id: environment.id,
    });
    expect(scoped.error).toBeNull();
    expect(scoped.data).toEqual({
      stages: [{ id: stageA.id, name: "Fundação", recognizedCents: "1000" }],
      environments: [{ id: environment.id, name: "Sala", recognizedCents: "1000" }],
    });

    await executeFinancialCommand(user, scenario.workA, randomUUID(), {
      version: 1, type: "pay", occurredOn: "2026-09-28", sourceKind: "cash", accountId: account.id,
      counterpartyId: counterparty.id, amount: "2500", allocations: [{ installmentId: installment.id, amount: "2500" }],
    });
    expect(await read()).toEqual(expected);
    await expect((scenario.userB.client as unknown as CostDimensionRpc).rpc("financial_cost_dimensions", {
      p_work_id: scenario.workA, p_from: null, p_to: null, p_counterparty_id: null,
      p_category_id: null, p_stage_id: null, p_environment_id: null,
    })).resolves.toMatchObject({ error: { code: "42501" } });
  });
});
