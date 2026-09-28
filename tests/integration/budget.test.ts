import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Scenario } from "../helpers/scenario";
import { createScenario } from "../helpers/scenario";
import { deleteLocalBudgetFixtures } from "../helpers/local-cleanup";

type BudgetLine = {
  line_id: string;
  scope_item_id: string;
  quantity: string;
  unit_price: string;
  line_total_cents: string;
};

type BudgetSnapshot = {
  has_budget: boolean;
  current_total_cents: string | null;
  initial_total_cents: string | null;
  lines: BudgetLine[];
};

async function budgetSnapshot(client: SupabaseClient, workId: string): Promise<BudgetSnapshot> {
  const result = await client.rpc("budget_snapshot", { p_work_id: workId });
  if (result.error) throw result.error;
  return result.data as unknown as BudgetSnapshot;
}

async function addCategory(client: SupabaseClient, workId: string) {
  const result = await client.from("categories").insert({ work_id: workId, name: "Materiais" }).select("id").single();
  if (result.error) throw result.error;
  return result.data.id;
}

async function createDraft(client: SupabaseClient, workId: string, reason: string) {
  const result = await client.rpc("create_budget_draft", { p_work_id: workId, p_reason: reason });
  if (result.error) throw result.error;
  return result.data;
}

async function addLine(client: SupabaseClient, workId: string, draftId: string, categoryId: string, unitPrice: string) {
  const result = await client.rpc("save_budget_line", {
    p_work_id: workId,
    p_draft_id: draftId,
    p_expected_version: 1,
    p_line: {
      scope_item_id: null,
      name: "Revestimento",
      item_type: "material",
      cost_domain: "construction",
      category_id: categoryId,
      stage_id: null,
      environment_id: null,
      unit: "m²",
      quantity: "0.500000",
      unit_price: unitPrice,
      notes: null,
    },
  });
  if (result.error) throw result.error;
  return result.data as unknown as BudgetLine & { version: number };
}

describe("versioned budget commands", () => {
  let scenario: Scenario;

  beforeEach(async () => {
    scenario = await createScenario();
  });

  afterEach(async () => {
    if (scenario) {
      deleteLocalBudgetFixtures([scenario.workA]);
      await scenario.cleanup();
    }
  });

  it("serializes concurrent starts so one work has only one editable budget draft", async () => {
    const attempts = await Promise.all([
      scenario.userA.client.rpc("create_budget_draft", { p_work_id: scenario.workA, p_reason: "Orçamento inicial" }),
      scenario.userA.client.rpc("create_budget_draft", { p_work_id: scenario.workA, p_reason: "Revisão concorrente" }),
    ]);
    expect(attempts.filter(({ data, error }) => data !== null && error === null)).toHaveLength(1);
    expect(attempts.filter(({ error }) => error?.code === "55000")).toHaveLength(1);
  });

  it("distinguishes undefined budget from explicitly published zero", async () => {
    const before = await budgetSnapshot(scenario.userA.client, scenario.workA);
    expect(before.has_budget).toBe(false);
    expect(before.current_total_cents).toBeNull();

    const categoryId = await addCategory(scenario.userA.client, scenario.workA);
    const draftId = await createDraft(scenario.userA.client, scenario.workA, "Orçamento inicial");
    await addLine(scenario.userA.client, scenario.workA, draftId, categoryId, "0");
    const published = await scenario.userA.client.rpc("publish_budget", {
      p_work_id: scenario.workA,
      p_draft_id: draftId,
      p_expected_version: 2,
    });
    expect(published.error).toBeNull();

    const after = await budgetSnapshot(scenario.userA.client, scenario.workA);
    expect(after.has_budget).toBe(true);
    expect(after.current_total_cents).toBe("0");
  });

  it("keeps decimal quantities, fractional unit prices, and cents exact in JSON", async () => {
    const categoryId = await addCategory(scenario.userA.client, scenario.workA);
    const draftId = await createDraft(scenario.userA.client, scenario.workA, "Orçamento inicial");
    const saved = await addLine(scenario.userA.client, scenario.workA, draftId, categoryId, "0.015000");
    expect(saved).toMatchObject({ quantity: "0.500000", unit_price: "0.015000", line_total_cents: "1" });

    const published = await scenario.userA.client.rpc("publish_budget", {
      p_work_id: scenario.workA,
      p_draft_id: draftId,
      p_expected_version: saved.version,
    });
    expect(published.error).toBeNull();
    const snapshot = await budgetSnapshot(scenario.userA.client, scenario.workA);
    expect(snapshot.current_total_cents).toBe("1");
    expect(snapshot.lines[0]).toMatchObject({ quantity: "0.500000", unit_price: "0.015000", line_total_cents: "1" });
  });

  it("rejects stale edits and rejects another owner's snapshot and publication", async () => {
    const categoryId = await addCategory(scenario.userA.client, scenario.workA);
    const draftId = await createDraft(scenario.userA.client, scenario.workA, "Orçamento inicial");
    const saved = await addLine(scenario.userA.client, scenario.workA, draftId, categoryId, "12.500000");

    const stale = await scenario.userA.client.rpc("save_budget_line", {
      p_work_id: scenario.workA,
      p_draft_id: draftId,
      p_expected_version: 1,
      p_line: {
        scope_item_id: saved.scope_item_id,
        name: "Revestimento",
        item_type: "material",
        cost_domain: "construction",
        category_id: categoryId,
        stage_id: null,
        environment_id: null,
        unit: "m²",
        quantity: "0.500000",
        unit_price: "0.015000",
        notes: null,
      },
    });
    expect(stale.error?.code).toBe("40001");

    const hidden = await scenario.userB.client.rpc("budget_snapshot", { p_work_id: scenario.workA });
    expect(hidden.error?.code).toBe("42501");
    const denied = await scenario.userB.client.rpc("publish_budget", {
      p_work_id: scenario.workA,
      p_draft_id: draftId,
      p_expected_version: saved.version,
    });
    expect(denied.error?.code).toBe("42501");
  });

  it("allows only one concurrent publication of the same draft version", async () => {
    const categoryId = await addCategory(scenario.userA.client, scenario.workA);
    const draftId = await createDraft(scenario.userA.client, scenario.workA, "Orçamento inicial");
    const saved = await addLine(scenario.userA.client, scenario.workA, draftId, categoryId, "100.000000");

    const attempts = await Promise.all([
      scenario.userA.client.rpc("publish_budget", {
        p_work_id: scenario.workA,
        p_draft_id: draftId,
        p_expected_version: saved.version,
      }),
      scenario.userA.client.rpc("publish_budget", {
        p_work_id: scenario.workA,
        p_draft_id: draftId,
        p_expected_version: saved.version,
      }),
    ]);
    expect(attempts.filter(({ error }) => error === null)).toHaveLength(1);
    expect(attempts.filter(({ error }) => error?.code === "40001")).toHaveLength(1);
    const snapshot = await budgetSnapshot(scenario.userA.client, scenario.workA);
    expect(snapshot.current_total_cents).toBe("5000");
  });
});
