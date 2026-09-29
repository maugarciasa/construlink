import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Scenario } from "../helpers/scenario";
import { createScenario } from "../helpers/scenario";
import { deleteLocalBudgetFixtures } from "../helpers/local-cleanup";

const PROJECT_ID = "construlink-local-20260928-a83d";

type Command = Record<string, unknown>;
type CommandResult = {
  data: Record<string, unknown> | null;
  error: { code?: string; message?: string } | null;
};

async function runCommand(client: SupabaseClient, workId: string, key: string, command: Command): Promise<CommandResult> {
  const rpcClient = client as unknown as {
    rpc(name: string, args: Record<string, unknown>): Promise<CommandResult>;
  };
  return rpcClient.rpc("execute_financial_command", {
    p_work_id: workId,
    p_key: key,
    p_command: command,
  });
}

function cleanFinancialFixture(workId: string) {
  const root = process.cwd();
  const config = readFileSync(resolve(root, "supabase/config.toml"), "utf8");
  if (!config.includes(`project_id = "${PROJECT_ID}"`) || !/^[0-9a-f-]{36}$/i.test(workId)) {
    throw new Error("Refusing financial cleanup outside the isolated Construlink local project.");
  }
  const sql = `do $cleanup$
  begin
    alter table public.audit_log disable trigger audit_log_immutable;
    alter table public.command_requests disable trigger command_requests_immutable;
    alter table public.commitment_effects disable trigger commitment_effects_immutable;
    alter table public.recognition_effects disable trigger recognition_effects_immutable;
    alter table public.installments disable trigger installments_immutable;
    alter table public.obligations disable trigger obligations_immutable;
    alter table public.operation_items disable trigger operation_items_draft_guard;
    alter table public.operations disable trigger operations_draft_guard;
    alter table public.finance_events disable trigger finance_events_immutable;
    delete from public.audit_log where work_id = '${workId}'::uuid;
    delete from public.command_requests where work_id = '${workId}'::uuid;
    delete from public.installments where work_id = '${workId}'::uuid;
    delete from public.commitment_effects where work_id = '${workId}'::uuid;
    delete from public.recognition_effects where work_id = '${workId}'::uuid;
    delete from public.obligations where work_id = '${workId}'::uuid;
    delete from public.operation_items where work_id = '${workId}'::uuid;
    delete from public.operations where work_id = '${workId}'::uuid;
    delete from public.finance_events where work_id = '${workId}'::uuid;
    delete from public.counterparties where work_id = '${workId}'::uuid;
    alter table public.audit_log enable trigger audit_log_immutable;
    alter table public.command_requests enable trigger command_requests_immutable;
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
    cwd: root,
    encoding: "utf8",
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
}

describe("atomic financial commands", () => {
  let scenario: Scenario;
  let scopeItemId: string;
  let counterpartyId: string;

  beforeEach(async () => {
    scenario = await createScenario();
    const category = await scenario.userA.client.from("categories")
      .insert({ work_id: scenario.workA, name: "Materiais" }).select("id").single();
    if (category.error) throw category.error;
    const scope = await scenario.userA.client.from("scope_items").insert({
      work_id: scenario.workA,
      name: "Bloco estrutural",
      item_type: "material",
      cost_domain: "construction",
      category_id: category.data.id,
      unit: "un",
    }).select("id").single();
    if (scope.error) throw scope.error;
    scopeItemId = scope.data.id;
    const counterparty = await scenario.userA.client.from("counterparties").insert({
      work_id: scenario.workA,
      name: "Fornecedor de teste",
    }).select("id").single();
    if (counterparty.error) throw counterparty.error;
    counterpartyId = counterparty.data.id;
  });

  afterEach(async () => {
    if (!scenario) return;
    cleanFinancialFixture(scenario.workA);
    deleteLocalBudgetFixtures([scenario.workA]);
    await scenario.cleanup();
  });

  it("confirms one million cents, creates exact installments, and recognizes partial receipts without duplicate cost", async () => {
    const commitment = {
      version: 1,
      type: "confirm_commitment",
      occurredOn: "2026-09-28",
      counterpartyId,
      items: [{ scopeItemId, quantity: "10", unitPrice: "1000.000000" }],
    };
    const committed = await runCommand(scenario.userA.client, scenario.workA, "65000000-0000-4000-8000-000000000001", commitment);
    expect(committed.error).toBeNull();
    expect(committed.data).toMatchObject({ type: "confirm_commitment", confirmedTotalCents: "1000000", operationVersion: 2 });
    const operationId = String(committed.data?.operationId);
    const operationItemIds = committed.data?.operationItemIds as string[];
    const persistedItems = await scenario.userA.client.from("operation_items").select("id")
      .eq("work_id", scenario.workA).eq("operation_id", operationId);
    expect(persistedItems.error).toBeNull();
    expect(persistedItems.data?.map(({ id }) => id)).toEqual(operationItemIds);

    const replay = await runCommand(scenario.userA.client, scenario.workA, "65000000-0000-4000-8000-000000000001", commitment);
    expect(replay.error).toBeNull();
    expect(replay.data?.eventId).toBe(committed.data?.eventId);
    expect((await scenario.userA.client.from("finance_events").select("id").eq("work_id", scenario.workA)).data).toHaveLength(1);
    expect((await scenario.userA.client.from("recognition_effects").select("id").eq("work_id", scenario.workA)).data).toHaveLength(0);

    const conflict = await runCommand(scenario.userA.client, scenario.workA, "65000000-0000-4000-8000-000000000001", {
      ...commitment,
      occurredOn: "2026-09-27",
    });
    expect(conflict.error?.code).toBe("23505");

    const obligation = await runCommand(scenario.userA.client, scenario.workA, "65000000-0000-4000-8000-000000000002", {
      version: 1,
      type: "create_obligation",
      occurredOn: "2026-09-28",
      operationId,
      expectedVersion: 2,
      counterpartyId,
      installments: [
        { dueOn: "2026-10-01", amount: "500000" },
        { dueOn: "2026-11-01", amount: "500000" },
      ],
    });
    expect(obligation.error).toBeNull();
    expect(obligation.data).toMatchObject({ type: "create_obligation", totalAmountCents: "1000000", operationVersion: 3 });
    const installmentRows = await scenario.userA.client.from("installments").select("original_amount_cents")
      .eq("work_id", scenario.workA).order("installment_number");
    expect(installmentRows.error).toBeNull();
    expect(installmentRows.data?.map((row) => row.original_amount_cents)).toEqual([500000, 500000]);

    const overcommit = await runCommand(scenario.userA.client, scenario.workA, "65000000-0000-4000-8000-000000000003", {
      version: 1,
      type: "create_obligation",
      occurredOn: "2026-09-28",
      operationId,
      expectedVersion: 3,
      counterpartyId,
      installments: [{ dueOn: "2026-12-01", amount: "1" }],
    });
    expect(overcommit.error?.code).toBe("23514");

    const partial = await runCommand(scenario.userA.client, scenario.workA, "65000000-0000-4000-8000-000000000004", {
      version: 1,
      type: "recognize",
      occurredOn: "2026-09-28",
      operationId,
      expectedVersion: 3,
      items: [{ operationItemId: operationItemIds[0], quantity: "4" }],
    });
    expect(partial.error).toBeNull();
    expect(partial.data).toMatchObject({ recognizedAmountCents: "400000", operationVersion: 4 });

    const stale = await runCommand(scenario.userA.client, scenario.workA, "65000000-0000-4000-8000-000000000005", {
      version: 1,
      type: "recognize",
      occurredOn: "2026-09-28",
      operationId,
      expectedVersion: 3,
      items: [{ operationItemId: operationItemIds[0], quantity: "1" }],
    });
    expect(stale.error?.code).toBe("40001");

    const remainder = await runCommand(scenario.userA.client, scenario.workA, "65000000-0000-4000-8000-000000000006", {
      version: 1,
      type: "recognize",
      occurredOn: "2026-09-28",
      operationId,
      expectedVersion: 4,
      items: [{ operationItemId: operationItemIds[0], quantity: "6" }],
    });
    expect(remainder.error).toBeNull();
    expect(remainder.data).toMatchObject({ recognizedAmountCents: "600000", operationVersion: 5 });

    const commitmentEffects = await scenario.userA.client.from("commitment_effects").select("amount_delta_cents")
      .eq("work_id", scenario.workA);
    const recognitionEffects = await scenario.userA.client.from("recognition_effects").select("amount_delta_cents")
      .eq("work_id", scenario.workA);
    const payments = await scenario.userA.client.from("payments").select("id").eq("work_id", scenario.workA);
    expect(commitmentEffects.data?.map((row) => row.amount_delta_cents)).toEqual([1000000]);
    expect(recognitionEffects.data?.map((row) => row.amount_delta_cents).sort((a, b) => a - b)).toEqual([400000, 600000]);
    expect(payments.data).toHaveLength(0);
    const tooMuch = await runCommand(scenario.userA.client, scenario.workA, "65000000-0000-4000-8000-000000000007", {
      version: 1,
      type: "recognize",
      occurredOn: "2026-09-28",
      operationId,
      expectedVersion: 5,
      items: [{ operationItemId: operationItemIds[0], quantity: "0.000001" }],
    });
    expect(tooMuch.error?.code).toBe("23514");
  });

  it("allocates cent rounding from cumulative recognized quantity", async () => {
    const category = await scenario.userA.client.from("categories")
      .select("id").eq("work_id", scenario.workA).eq("name", "Materiais").single();
    expect(category.error).toBeNull();
    const scope = await scenario.userA.client.from("scope_items").insert({
      work_id: scenario.workA,
      name: "Item fracionário",
      item_type: "material",
      cost_domain: "construction",
      category_id: category.data!.id,
      unit: "un",
    }).select("id").single();
    expect(scope.error).toBeNull();

    const committed = await runCommand(scenario.userA.client, scenario.workA, "65000000-0000-4000-8000-000000000021", {
      version: 1,
      type: "confirm_commitment",
      occurredOn: "2026-09-28",
      counterpartyId,
      items: [{ scopeItemId: scope.data!.id, quantity: "2", unitPrice: "0.014" }],
    });
    expect(committed.error).toBeNull();
    expect(committed.data?.confirmedTotalCents).toBe("3");
    const operationId = String(committed.data?.operationId);
    const [operationItemId] = committed.data?.operationItemIds as string[];

    const first = await runCommand(scenario.userA.client, scenario.workA, "65000000-0000-4000-8000-000000000022", {
      version: 1,
      type: "recognize",
      occurredOn: "2026-09-28",
      operationId,
      expectedVersion: 2,
      items: [{ operationItemId, quantity: "1" }],
    });
    expect(first.error).toBeNull();
    expect(first.data?.recognizedAmountCents).toBe("1");

    const second = await runCommand(scenario.userA.client, scenario.workA, "65000000-0000-4000-8000-000000000023", {
      version: 1,
      type: "recognize",
      occurredOn: "2026-09-28",
      operationId,
      expectedVersion: 3,
      items: [{ operationItemId, quantity: "1" }],
    });
    expect(second.error).toBeNull();
    expect(second.data?.recognizedAmountCents).toBe("2");

    const effects = await scenario.userA.client.from("recognition_effects")
      .select("amount_delta_cents").eq("work_id", scenario.workA);
    expect(effects.error).toBeNull();
    expect(effects.data?.reduce((sum, row) => sum + row.amount_delta_cents, 0)).toBe(3);
  });

  it("serializes concurrent retries and rejects cross-owner and anonymous commands", async () => {
    const key = "65000000-0000-4000-8000-000000000011";
    const command = {
      version: 1,
      type: "confirm_commitment",
      occurredOn: "2026-09-28",
      counterpartyId,
      items: [{ scopeItemId, quantity: "10", unitPrice: "1000.000000" }],
    };
    const attempts = await Promise.all([
      runCommand(scenario.userA.client, scenario.workA, key, command),
      runCommand(scenario.userA.client, scenario.workA, key, command),
    ]);
    expect(attempts.map(({ error }) => error)).toEqual([null, null]);
    expect(attempts[0].data?.eventId).toBe(attempts[1].data?.eventId);
    const events = await scenario.userA.client.from("finance_events").select("id").eq("work_id", scenario.workA);
    expect(events.data).toHaveLength(1);

    const crossOwner = await runCommand(scenario.userB.client, scenario.workB, "65000000-0000-4000-8000-000000000012", {
      ...command,
      counterpartyId,
    });
    expect(crossOwner.error?.code).toBe("23503");
    const anonymous = await runCommand(scenario.publicClient, scenario.workA, "65000000-0000-4000-8000-000000000013", command);
    expect(anonymous.error?.code).toBe("42501");
  });
});
