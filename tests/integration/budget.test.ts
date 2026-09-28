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

  it("deletes an owned draft line through its command without direct table DELETE", async () => {
    const categoryId = await addCategory(scenario.userA.client, scenario.workA);
    const draftId = await createDraft(scenario.userA.client, scenario.workA, "Orçamento inicial");
    const saved = await addLine(scenario.userA.client, scenario.workA, draftId, categoryId, "12.500000");

    const deleted = await scenario.userA.client.rpc("delete_budget_line", {
      p_work_id: scenario.workA,
      p_draft_id: draftId,
      p_line_id: saved.line_id,
      p_expected_version: saved.version,
    });
    expect(deleted.error).toBeNull();

    const line = await scenario.userA.client.from("budget_lines").select("id").eq("id", saved.line_id).maybeSingle();
    expect(line.error).toBeNull();
    expect(line.data).toBeNull();
    const version = await scenario.userA.client.from("budget_versions").select("version").eq("id", draftId).single();
    expect(version.error).toBeNull();
    expect(version.data).not.toBeNull();
    expect(version.data!.version).toBe(saved.version + 1);
  });

  it("rejects publishing a forecast draft version changed in another tab", async () => {
    const categoryId = await addCategory(scenario.userA.client, scenario.workA);
    const budgetDraftId = await createDraft(scenario.userA.client, scenario.workA, "Orçamento inicial");
    const budgetLine = await addLine(scenario.userA.client, scenario.workA, budgetDraftId, categoryId, "12.500000");
    const budgetPublished = await scenario.userA.client.rpc("publish_budget", {
      p_work_id: scenario.workA,
      p_draft_id: budgetDraftId,
      p_expected_version: budgetLine.version,
    });
    expect(budgetPublished.error).toBeNull();

    const forecastDraft = await scenario.userA.client.rpc("create_forecast_draft", {
      p_work_id: scenario.workA,
      p_reason: "Revisão manual",
      p_as_of: "2026-09-28",
      p_coverage_complete: false,
    });
    expect(forecastDraft.error).toBeNull();
    const savedForecastLine = await scenario.userA.client.rpc("save_forecast_line", {
      p_work_id: scenario.workA,
      p_draft_id: forecastDraft.data!,
      p_expected_version: 1,
      p_scope_item_id: budgetLine.scope_item_id,
      p_remaining_cost_cents: "12345",
      p_note: "Estimativa conferida",
    });
    expect(savedForecastLine.error).toBeNull();

    const versionedClient = scenario.userA.client as unknown as {
      rpc(name: string, args: Record<string, unknown>): Promise<{ data: unknown; error: { code: string } | null }>;
    };
    const stalePublish = await versionedClient.rpc("publish_forecast", {
      p_work_id: scenario.workA,
      p_draft_id: forecastDraft.data!,
      p_expected_version: 1,
    });
    expect(stalePublish.error?.code).toBe("40001");

    const currentPublish = await versionedClient.rpc("publish_forecast", {
      p_work_id: scenario.workA,
      p_draft_id: forecastDraft.data!,
      p_expected_version: 2,
    });
    expect(currentPublish.error).toBeNull();
  });
});
