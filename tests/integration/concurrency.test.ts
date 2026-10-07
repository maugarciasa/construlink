import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Scenario } from "../helpers/scenario";
import { createScenario } from "../helpers/scenario";
import { deleteLocalBudgetFixtures } from "../helpers/local-cleanup";

const PROJECT_ID = "construlink-local-20260928-a83d";
type CommandResult = { data: Record<string, unknown> | null; error: { code?: string; message?: string } | null };

async function command(client: SupabaseClient, workId: string, key: string, payload: Record<string, unknown>): Promise<CommandResult> {
  const rpcClient = client as unknown as {
    rpc(name: string, args: Record<string, unknown>): Promise<CommandResult>;
  };
  return rpcClient.rpc("execute_financial_command", { p_work_id: workId, p_key: key, p_command: payload });
}

function cleanFixture(workId: string) {
  const root = process.cwd();
  if (!readFileSync(resolve(root, "supabase/config.toml"), "utf8").includes(`project_id = "${PROJECT_ID}"`)) {
    throw new Error("Refusing cleanup outside Construlink local.");
  }
  const sql = `do $cleanup$
  begin
    alter table public.audit_log disable trigger audit_log_immutable;
    alter table public.command_requests disable trigger command_requests_immutable;
    alter table public.cash_entries disable trigger cash_entries_immutable;
    alter table public.payment_allocations disable trigger payment_allocations_immutable;
    alter table public.supplier_credit_effects disable trigger supplier_credit_effects_immutable;
    alter table public.recognition_effects disable trigger recognition_effects_immutable;
    alter table public.commitment_effects disable trigger commitment_effects_immutable;
    alter table public.payments disable trigger payments_immutable;
    alter table public.installments disable trigger installments_immutable;
    alter table public.obligations disable trigger obligations_immutable;
    alter table public.operation_items disable trigger operation_items_draft_guard;
    alter table public.operations disable trigger operations_draft_guard;
    alter table public.finance_events disable trigger finance_events_immutable;
    delete from public.audit_log where work_id = '${workId}'::uuid;
    delete from public.command_requests where work_id = '${workId}'::uuid;
    delete from public.payment_allocations where work_id = '${workId}'::uuid;
    delete from public.cash_entries where work_id = '${workId}'::uuid;
    delete from public.supplier_credit_effects where work_id = '${workId}'::uuid;
    delete from public.payments where work_id = '${workId}'::uuid;
    delete from public.installments where work_id = '${workId}'::uuid;
    delete from public.obligations where work_id = '${workId}'::uuid;
    delete from public.recognition_effects where work_id = '${workId}'::uuid;
    delete from public.commitment_effects where work_id = '${workId}'::uuid;
    delete from public.operation_items where work_id = '${workId}'::uuid;
    delete from public.operations where work_id = '${workId}'::uuid;
    delete from public.funding_sources where work_id = '${workId}'::uuid;
    delete from public.financial_accounts where work_id = '${workId}'::uuid;
    delete from public.counterparties where work_id = '${workId}'::uuid;
    delete from public.finance_events where work_id = '${workId}'::uuid;
    alter table public.audit_log enable trigger audit_log_immutable;
    alter table public.command_requests enable trigger command_requests_immutable;
    alter table public.cash_entries enable trigger cash_entries_immutable;
    alter table public.payment_allocations enable trigger payment_allocations_immutable;
    alter table public.supplier_credit_effects enable trigger supplier_credit_effects_immutable;
    alter table public.recognition_effects enable trigger recognition_effects_immutable;
    alter table public.commitment_effects enable trigger commitment_effects_immutable;
    alter table public.payments enable trigger payments_immutable;
    alter table public.installments enable trigger installments_immutable;
    alter table public.obligations enable trigger obligations_immutable;
    alter table public.operation_items enable trigger operation_items_draft_guard;
    alter table public.operations enable trigger operations_draft_guard;
    alter table public.finance_events enable trigger finance_events_immutable;
  end;
  $cleanup$;`;
  execFileSync(process.execPath, [resolve(root, "node_modules/supabase/dist/supabase.js"), "db", "query", sql,
    "--local", "--workdir", root, "--output-format", "json"], {
    cwd: root, encoding: "utf8", windowsHide: true, stdio: ["ignore", "pipe", "pipe"],
  });
}

describe("payment concurrency", () => {
  let scenario: Scenario;
  const occurredOn = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(new Date());

  beforeEach(async () => { scenario = await createScenario(); });
  afterEach(async () => {
    if (!scenario) return;
    cleanFixture(scenario.workA);
    deleteLocalBudgetFixtures([scenario.workA]);
    await scenario.cleanup();
  });

  it("serializes two distinct 800000-cent payments against a 1000000-cent balance", async () => {
    const user = scenario.userA.client;
    const counterparty = await user.from("counterparties")
      .insert({ work_id: scenario.workA, name: "Fornecedor concorrente" }).select("id").single();
    const account = await user.from("financial_accounts")
      .insert({ work_id: scenario.workA, name: "Conta", account_type: "checking" }).select("id").single();
    const category = await user.from("categories")
      .insert({ work_id: scenario.workA, name: "Material" }).select("id").single();
    expect(counterparty.error ?? account.error ?? category.error).toBeNull();

    const scope = await user.from("scope_items").insert({
      work_id: scenario.workA, name: "Cimento", item_type: "material", cost_domain: "construction",
      category_id: category.data!.id, unit: "lote",
    }).select("id").single();
    expect(scope.error).toBeNull();

    expect((await command(user, scenario.workA, "a7000000-0000-4000-8000-000000000001", {
      version: 1, type: "fund", occurredOn, accountId: account.data!.id, amount: "1000000",
      sourceName: "Recursos próprios", sourceType: "own",
    })).error).toBeNull();

    const commitment = await command(user, scenario.workA, "a7000000-0000-4000-8000-000000000002", {
      version: 1, type: "confirm_commitment", occurredOn, counterpartyId: counterparty.data!.id,
      items: [{ scopeItemId: scope.data!.id, quantity: "1", unitPrice: "10000" }],
    });
    expect(commitment.error).toBeNull();
    const obligation = await command(user, scenario.workA, "a7000000-0000-4000-8000-000000000003", {
      version: 1, type: "create_obligation", occurredOn, operationId: commitment.data!.operationId,
      expectedVersion: 2, counterpartyId: counterparty.data!.id,
      installments: [{ dueOn: occurredOn, amount: "1000000" }],
    });
    expect(obligation.error).toBeNull();
    const installment = await user.from("installments").select("id").eq("work_id", scenario.workA).single();
    expect(installment.error).toBeNull();

    const makePayment = (key: string) => command(user, scenario.workA, key, {
      version: 1, type: "pay", occurredOn, sourceKind: "cash", accountId: account.data!.id,
      counterpartyId: counterparty.data!.id, amount: "800000",
      allocations: [{ installmentId: installment.data!.id, amount: "800000" }],
    });
    const results = await Promise.all([
      makePayment("a7000000-0000-4000-8000-000000000004"),
      makePayment("a7000000-0000-4000-8000-000000000005"),
    ]);
    expect(results.filter(({ error }) => error === null)).toHaveLength(1);
    expect(results.filter(({ error }) => error !== null)).toHaveLength(1);

    const payments = await user.from("payments").select("amount_cents").eq("work_id", scenario.workA);
    const allocations = await user.from("payment_allocations").select("amount_cents").eq("work_id", scenario.workA);
    const cash = await user.from("cash_entries").select("amount_cents").eq("work_id", scenario.workA);
    expect(payments.data?.reduce((sum, row) => sum + BigInt(row.amount_cents), BigInt(0))).toBe(BigInt(800000));
    expect(allocations.data?.reduce((sum, row) => sum + BigInt(row.amount_cents), BigInt(0))).toBe(BigInt(800000));
    expect(cash.data?.reduce((sum, row) => sum + BigInt(row.amount_cents), BigInt(0))).toBe(BigInt(200000));
  });

  it("replays concurrent duplicate submissions and rejects a changed payload under the same key", async () => {
    const user = scenario.userA.client;
    const account = await user.from("financial_accounts").insert({
      work_id: scenario.workA, name: "Conta idempotente", account_type: "checking",
    }).select("id").single();
    expect(account.error).toBeNull();

    const key = "a7000000-0000-4000-8000-000000000006";
    const payload = {
      version: 1, type: "fund", occurredOn, accountId: account.data!.id,
      amount: "1000", sourceName: "Aporte idempotente", sourceType: "own",
    };
    const duplicateResults = await Promise.all([
      command(user, scenario.workA, key, payload),
      command(user, scenario.workA, key, payload),
    ]);
    expect(duplicateResults.map(({ error }) => error)).toEqual([null, null]);
    expect(duplicateResults[0]?.data).toEqual(duplicateResults[1]?.data);

    const changedPayload = await command(user, scenario.workA, key, { ...payload, amount: "2000" });
    expect(changedPayload.error).toMatchObject({
      code: "23505",
      message: "idempotency key was already used with another payload",
    });

    const requests = await user.from("command_requests").select("id,finance_event_id")
      .eq("work_id", scenario.workA).eq("idempotency_key", key);
    const cash = await user.from("cash_entries").select("amount_cents")
      .eq("work_id", scenario.workA).eq("financial_account_id", account.data!.id);
    expect(requests.error ?? cash.error).toBeNull();
    expect(requests.data).toHaveLength(1);
    expect(cash.data).toHaveLength(1);
    expect(cash.data?.[0]?.amount_cents).toBe(1000);
  });
});



