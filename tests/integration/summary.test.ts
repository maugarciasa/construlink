import { afterEach, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Scenario } from "../helpers/scenario";
import { deleteLocalBudgetFixtures } from "../helpers/local-cleanup";
import { createScenario } from "../helpers/scenario";
import { fetchFinancialSummary } from "../../src/modules/dashboard/summary";
import { executeFinancialCommand } from "../../src/modules/finance/commands";

const PROJECT_ID = "construlink-local-20260928-a83d";

function shiftCivilDate(value: string, days: number): string {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(Date.UTC(year!, month! - 1, day! + days)).toISOString().slice(0, 10);
}

function workToday(): string {
  const values = Object.fromEntries(new Intl.DateTimeFormat("en-GB", {
    timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date()).map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

async function callRpc<T>(client: SupabaseClient, name: string, args: Record<string, unknown>): Promise<T> {
  const rpcClient = client as unknown as {
    rpc(rpcName: string, rpcArgs: Record<string, unknown>): Promise<{ data: unknown; error: unknown }>;
  };
  const { data, error } = await rpcClient.rpc(name, args);
  if (error) throw error;
  return data as T;
}

function cleanSummaryFinancialFixture(workId: string): void {
  const root = process.cwd();
  const config = readFileSync(resolve(root, "supabase/config.toml"), "utf8");
  if (!config.includes(`project_id = "${PROJECT_ID}"`) || !/^[0-9a-f-]{36}$/i.test(workId)) {
    throw new Error("Refusing financial cleanup outside the isolated Construlink local project.");
  }
  const sql = `do $cleanup$
  begin
    alter table public.audit_log disable trigger audit_log_immutable;
    alter table public.command_requests disable trigger command_requests_immutable;
    alter table public.payment_allocations disable trigger payment_allocations_immutable;
    alter table public.cash_entries disable trigger cash_entries_immutable;
    alter table public.payments disable trigger payments_immutable;
    alter table public.supplier_credit_effects disable trigger supplier_credit_effects_immutable;
    alter table public.supplier_credit_claims disable trigger supplier_credit_claims_immutable;
    alter table public.supplier_credit_claim_decisions disable trigger supplier_credit_claim_decisions_immutable;
    alter table public.commitment_effects disable trigger commitment_effects_immutable;
    alter table public.recognition_effects disable trigger recognition_effects_immutable;
    alter table public.installments disable trigger installments_immutable;
    alter table public.obligations disable trigger obligations_immutable;
    alter table public.operation_items disable trigger operation_items_draft_guard;
    alter table public.operations disable trigger operations_draft_guard;
    alter table public.finance_events disable trigger finance_events_immutable;
    delete from public.audit_log where work_id = '${workId}'::uuid;
    delete from public.command_requests where work_id = '${workId}'::uuid;
    delete from public.payment_allocations where work_id = '${workId}'::uuid;
    delete from public.cash_entries where work_id = '${workId}'::uuid;
    delete from public.supplier_credit_claim_decisions where work_id = '${workId}'::uuid;
    delete from public.supplier_credit_claims where work_id = '${workId}'::uuid;
    delete from public.supplier_credit_effects where work_id = '${workId}'::uuid;
    delete from public.installments where work_id = '${workId}'::uuid;
    delete from public.payments where work_id = '${workId}'::uuid;
    delete from public.obligations where work_id = '${workId}'::uuid;
    delete from public.commitment_effects where work_id = '${workId}'::uuid;
    delete from public.recognition_effects where work_id = '${workId}'::uuid;
    delete from public.operation_items where work_id = '${workId}'::uuid;
    delete from public.operations where work_id = '${workId}'::uuid;
    delete from public.finance_events where work_id = '${workId}'::uuid;
    delete from public.funding_sources where work_id = '${workId}'::uuid;
    delete from public.financial_accounts where work_id = '${workId}'::uuid;
    delete from public.counterparties where work_id = '${workId}'::uuid;
    alter table public.audit_log enable trigger audit_log_immutable;
    alter table public.command_requests enable trigger command_requests_immutable;
    alter table public.payment_allocations enable trigger payment_allocations_immutable;
    alter table public.cash_entries enable trigger cash_entries_immutable;
    alter table public.payments enable trigger payments_immutable;
    alter table public.supplier_credit_effects enable trigger supplier_credit_effects_immutable;
    alter table public.supplier_credit_claims enable trigger supplier_credit_claims_immutable;
    alter table public.supplier_credit_claim_decisions enable trigger supplier_credit_claim_decisions_immutable;
    alter table public.commitment_effects enable trigger commitment_effects_immutable;
    alter table public.recognition_effects enable trigger recognition_effects_immutable;
    alter table public.installments enable trigger installments_immutable;
    alter table public.obligations enable trigger obligations_immutable;
    alter table public.operation_items enable trigger operation_items_draft_guard;
    alter table public.operations enable trigger operations_draft_guard;
    alter table public.finance_events enable trigger finance_events_immutable;
  end;
  $cleanup$;`;
  const cli = resolve(root, "node_modules/supabase/dist/supabase.js");
  execFileSync(process.execPath, [cli, "db", "query", sql, "--local", "--workdir", root, "--output-format", "json"], {
    cwd: root, encoding: "utf8", windowsHide: true, stdio: ["ignore", "pipe", "pipe"],
  });
}

type SummarySnapshot = {
  budgetCurrent: { construction: string } | null;
  recognized: { construction: string };
  commitmentOpen: { construction: string };
  paidCents: string;
  payableCents: string;
  cashBalanceCents: string;
  budgetVarianceConstructionCents: string | null;
  estimatedFinalConstructionCents: string | null;
  estimatedFinalVarianceConstructionCents: string | null;
  forecastStatus: "complete" | "partial" | "stale";
  monthly: Array<{ recognizedCents: string; paidCents: string }>;
  alerts: { constructionOverBudget: boolean };
};

describe("owner-scoped financial dashboard snapshot", () => {
  let scenario: Scenario | undefined;

  afterEach(async () => {
    if (scenario) {
      cleanSummaryFinancialFixture(scenario.workA);
      deleteLocalBudgetFixtures([scenario.workA]);
      await scenario.cleanup();
    }
    scenario = undefined;
  });

  it("returns explicit empty states and exact string money through authenticated Supabase", async () => {
    scenario = await createScenario();
    const summary = await fetchFinancialSummary(scenario.userA.client, scenario.workA, "2026-09-28");

    expect(summary).toMatchObject({
      asOf: "2026-09-28",
      budgetInitial: null,
      budgetCurrent: null,
      recognized: { construction: "0", total: "0" },
      commitmentOpen: { construction: "0", total: "0" },
      payableCents: "0",
      paidCents: "0",
      cashBalanceCents: "0",
      estimatedFinalConstructionCents: null,
      forecastStatus: "partial",
    });
    expect(summary.monthly).toHaveLength(12);
    expect(summary.monthly.every(({ recognizedCents, paidCents }) =>
      typeof recognizedCents === "string" && typeof paidCents === "string")).toBe(true);
  });

  it("denies cross-owner and anonymous summary calls", async () => {
    scenario = await createScenario();
    const otherOwner = await scenario.userB.client.rpc("financial_summary", {
      p_work_id: scenario.workA,
      p_as_of: "2026-09-28",
    });
    const anonymous = await scenario.publicClient.rpc("financial_summary", {
      p_work_id: scenario.workA,
      p_as_of: "2026-09-28",
    });

    expect(otherOwner.error?.code).toBe("42501");
    expect(anonymous.error?.code).toBe("42501");
  });

  it("keeps as-of aggregates, EAC, paid obligations and cash coherent through one snapshot", async () => {
    scenario = await createScenario();
    const today = workToday();
    const yesterday = shiftCivilDate(today, -1);
    const client = scenario.userA.client;
    const category = await client.from("categories").insert({ work_id: scenario.workA, name: "Materiais" })
      .select("id").single();
    if (category.error) throw category.error;
    const scopes = await client.from("scope_items").insert([
      { work_id: scenario.workA, name: "Execução contratada", item_type: "service", cost_domain: "construction", category_id: category.data.id, unit: "serviço" },
      { work_id: scenario.workA, name: "Escopo futuro", item_type: "service", cost_domain: "construction", category_id: category.data.id, unit: "serviço" },
    ]).select("id,name");
    if (scopes.error) throw scopes.error;
    const contractedScope = scopes.data.find(({ name }) => name === "Execução contratada")?.id;
    const futureScope = scopes.data.find(({ name }) => name === "Escopo futuro")?.id;
    if (!contractedScope || !futureScope) throw new Error("Summary fixture scope rows were not returned.");
    const counterparty = await client.from("counterparties").insert({ work_id: scenario.workA, name: "Prestador de teste" })
      .select("id").single();
    if (counterparty.error) throw counterparty.error;
    const account = await client.from("financial_accounts").insert({
      work_id: scenario.workA, name: "Conta de teste", account_type: "checking",
    }).select("id").single();
    if (account.error) throw account.error;

    await executeFinancialCommand(client, scenario.workA, randomUUID(), {
      version: 1, type: "fund", occurredOn: today, accountId: account.data.id,
      amount: "5000", sourceName: "Capital próprio", sourceType: "own",
    });
    const commitment = await executeFinancialCommand(client, scenario.workA, randomUUID(), {
      version: 1, type: "confirm_commitment", occurredOn: today, counterpartyId: counterparty.data.id,
      items: [{ scopeItemId: contractedScope, quantity: "1", unitPrice: "100.000000" }],
    });
    if (commitment.type !== "confirm_commitment") throw new Error("Unexpected commitment result.");
    const obligation = await executeFinancialCommand(client, scenario.workA, randomUUID(), {
      version: 1, type: "create_obligation", occurredOn: today, operationId: commitment.operationId,
      expectedVersion: commitment.operationVersion, counterpartyId: counterparty.data.id,
      installments: [{ dueOn: shiftCivilDate(today, 5), amount: "10000" }],
    });
    if (obligation.type !== "create_obligation") throw new Error("Unexpected obligation result.");
    await executeFinancialCommand(client, scenario.workA, randomUUID(), {
      version: 1, type: "recognize", occurredOn: today, operationId: commitment.operationId,
      expectedVersion: obligation.operationVersion,
      items: [{ operationItemId: commitment.operationItemIds[0]!, quantity: "0.4" }],
    });
    const payment = await executeFinancialCommand(client, scenario.workA, randomUUID(), {
      version: 1, type: "pay", occurredOn: today, sourceKind: "cash", accountId: account.data.id,
      counterpartyId: counterparty.data.id, amount: "2000",
      allocations: [{ installmentId: (await client.from("installments").select("id")
        .eq("work_id", scenario.workA).eq("obligation_id", obligation.obligationId).single()).data!.id, amount: "2000" }],
    });
    if (payment.type !== "pay") throw new Error("Unexpected payment result.");

    const historical = await callRpc<SummarySnapshot>(client, "financial_summary", {
      p_work_id: scenario.workA, p_as_of: yesterday,
    });
    expect(historical).toMatchObject({
      recognized: { construction: "0" }, commitmentOpen: { construction: "0" },
      paidCents: "0", payableCents: "0", cashBalanceCents: "0", estimatedFinalConstructionCents: null,
    });

    const budgetDraft = await callRpc<string>(client, "create_budget_draft", { p_work_id: scenario.workA, p_reason: "Orçamento inicial do teste" });
    const budgetLine = await callRpc<{ version: number }>(client, "save_budget_line", {
      p_work_id: scenario.workA, p_draft_id: budgetDraft, p_expected_version: 1,
      p_line: { scope_item_id: contractedScope, name: "Execução contratada", item_type: "service",
        cost_domain: "construction", category_id: category.data.id, unit: "serviço", quantity: "1", unit_price: "100.000000" },
    });
    await callRpc<string>(client, "publish_budget", {
      p_work_id: scenario.workA, p_draft_id: budgetDraft, p_expected_version: budgetLine.version,
    });
    const forecastDraft = await callRpc<string>(client, "create_forecast_draft", {
      p_work_id: scenario.workA, p_reason: "Estimativa do escopo não contratado", p_as_of: today, p_coverage_complete: false,
    });
    await callRpc(client, "save_forecast_line", {
      p_work_id: scenario.workA, p_draft_id: forecastDraft, p_expected_version: 1,
      p_scope_item_id: futureScope, p_remaining_cost_cents: "3000", p_note: null,
    });
    await callRpc(client, "publish_forecast", { p_work_id: scenario.workA, p_draft_id: forecastDraft, p_expected_version: 2 });

    const current = await callRpc<SummarySnapshot>(client, "financial_summary", {
      p_work_id: scenario.workA, p_as_of: today,
    });
    expect(current).toMatchObject({
      budgetCurrent: { construction: "10000" }, recognized: { construction: "4000" },
      commitmentOpen: { construction: "6000" }, paidCents: "2000", payableCents: "8000",
      cashBalanceCents: "3000", budgetVarianceConstructionCents: "-6000",
      estimatedFinalConstructionCents: "13000", estimatedFinalVarianceConstructionCents: "3000",
      forecastStatus: "partial", alerts: { constructionOverBudget: true },
    });
    expect(current.monthly[11]).toMatchObject({ recognizedCents: "4000", paidCents: "2000" });

    await executeFinancialCommand(client, scenario.workA, randomUUID(), {
      version: 1, type: "recognize", occurredOn: today, operationId: commitment.operationId,
      expectedVersion: 4,
      items: [{ operationItemId: commitment.operationItemIds[0]!, quantity: "0.6" }],
    });
    const stale = await callRpc<SummarySnapshot>(client, "financial_summary", {
      p_work_id: scenario.workA, p_as_of: today,
    });
    expect(stale.forecastStatus).toBe("stale");
    expect(stale.estimatedFinalConstructionCents).toBe("13000");

    const operation = await client.from("operations").select("version")
      .eq("work_id", scenario.workA).eq("id", commitment.operationId).single();
    if (operation.error) throw operation.error;
    const returned = await executeFinancialCommand(client, scenario.workA, randomUUID(), {
      version: 1, type: "return", occurredOn: today, operationId: commitment.operationId,
      expectedVersion: operation.data.version, reason: "Devolução parcial de teste", creditStatus: "claimed",
      items: [{
        operationItemId: commitment.operationItemIds[0]!, quantity: "0.2", amountCents: "2000",
        obligationAdjustments: [], creditAllocations: [{ paymentId: payment.paymentId, amountCents: "2000" }],
      }],
    });
    if (returned.type !== "return" || !returned.creditClaimIds[0]) {
      throw new Error("Unexpected return result.");
    }
    const accepted = await executeFinancialCommand(client, scenario.workA, randomUUID(), {
      version: 1, type: "adjust", mode: "accept_credit", occurredOn: today,
      claimId: returned.creditClaimIds[0], amountCents: "2000", reason: "Crédito aceito para teste",
    });
    if (accepted.type !== "adjust") throw new Error("Unexpected credit acceptance result.");
    const credit = await client.from("supplier_credit_effects").select("id")
      .eq("work_id", scenario.workA).eq("finance_event_id", accepted.eventId).single();
    if (credit.error) throw credit.error;
    const refund = await executeFinancialCommand(client, scenario.workA, randomUUID(), {
      version: 1, type: "refund", occurredOn: today, creditEffectId: credit.data.id,
      accountId: account.data.id, amountCents: "2000", reason: "Reembolso de teste",
    });
    if (refund.type !== "refund") throw new Error("Unexpected refund result.");
    await executeFinancialCommand(client, scenario.workA, randomUUID(), {
      version: 1, type: "reverse", occurredOn: today, sourceEventId: refund.eventId,
      paymentId: refund.paymentId, amountCents: "500", allocations: [], reason: "Estorno parcial do reembolso",
    });

    const netRefund = await callRpc<SummarySnapshot>(client, "financial_summary", {
      p_work_id: scenario.workA, p_as_of: today,
    });
    expect(netRefund).toMatchObject({
      recognized: { construction: "8000" }, paidCents: "500", cashBalanceCents: "4500",
      estimatedFinalConstructionCents: "11000", estimatedFinalVarianceConstructionCents: "1000",
    });
    expect(netRefund.monthly[11]).toMatchObject({ paidCents: "500" });
  });
});
