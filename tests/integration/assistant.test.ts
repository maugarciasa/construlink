import { afterEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { createAssistantDraft, AssistantWorkflowError } from "../../src/modules/assistant/workflows";
import { createReceiptExtraction } from "../../src/modules/assistant/receipt-workflow";
import type { AssistantRuntimeConfig } from "../../src/modules/assistant/config-values";
import type { AssistantProvider } from "../../src/modules/assistant/provider-transport";
import type { Scenario } from "../helpers/scenario";
import { createScenario } from "../helpers/scenario";

const config: AssistantRuntimeConfig = {
  model: "test-model",
  monthlyBudgetMicrosUsd: BigInt(1_000_000),
  inputRateMicrosUsdPerMillion: BigInt(150_000),
  outputRateMicrosUsdPerMillion: BigInt(600_000),
  maxInputTokens: 2_000,
  maxOutputTokens: 500,
};
const LOCAL_PROJECT_ID = "construlink-local-20260928-a83d";

const description = "Planejar itens gerais para a etapa de vedação.";
const validOutput = JSON.stringify({
  summary: "Rascunho geral para revisão.",
  assumptions: ["Projeto e quantidades não foram informados."],
  suggestions: [{
    name: "Alvenaria de vedação",
    category: "material",
    stage: "Vedação",
    unit: "m2",
    rationale: "Confirme composição e unidade no projeto.",
  }],
});
const validReceiptOutput = JSON.stringify({
  counterpartyName: "Depósito Silva",
  counterpartyDocument: null,
  issueDate: "2026-10-01",
  totalCents: 15450,
  items: [{ description: "Saco de cimento", quantity: 3, unit: "sc", unitPriceCents: 3500, totalCents: 10500 }],
  notes: "Cupom fiscal 004821",
});
const receiptInput = (workId: string) => ({
  workId,
  imageBase64: "ZmFrZS1pbWFnZS1ieXRlcw==",
  mimeType: "image/jpeg" as const,
  scopeItems: [],
});

type UsageRow = Record<string, unknown> & {
  id: string;
  status: string;
  provider: string;
  model: string;
  input_characters: number;
  actual_cost_usd: string | number | null;
};
type QueryResult = { data: UsageRow | null; error: { code?: string; message?: string } | null };
type UsageTableClient = {
  from(table: "assistant_requests"): {
    select(columns: "*"): {
      eq(column: "id", value: string): { single(): Promise<QueryResult> };
    };
  };
};

function usageTable(client: SupabaseClient) {
  return client as unknown as UsageTableClient;
}

function provisionTestBudget(userId: string, budgetUsd = 1) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(userId)) {
    throw new Error("Refusing an invalid assistant-budget fixture ID.");
  }
  if (!Number.isFinite(budgetUsd) || budgetUsd <= 0) throw new Error("Refusing an invalid assistant-budget fixture amount.");
  const root = process.cwd();
  if (!readFileSync(resolve(root, "supabase/config.toml"), "utf8").includes(`project_id = "${LOCAL_PROJECT_ID}"`)) {
    throw new Error("Refusing assistant-budget setup outside the isolated local Supabase project.");
  }
  const sql = `insert into app_private.assistant_monthly_budgets (user_id, monthly_budget_usd) values ('${userId}'::uuid, ${budgetUsd.toFixed(6)}) on conflict (user_id) do update set monthly_budget_usd = excluded.monthly_budget_usd;`;
  execFileSync(process.execPath, [
    resolve(root, "node_modules/supabase/dist/supabase.js"), "db", "query", sql,
    "--local", "--workdir", root, "--output-format", "json",
  ], { cwd: root, encoding: "utf8", windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
}

function createLocalAdminClient(): SupabaseClient {
  const root = process.cwd();
  if (!readFileSync(resolve(root, "supabase/config.toml"), "utf8").includes(`project_id = "${LOCAL_PROJECT_ID}"`)) {
    throw new Error("Refusing assistant admin client outside the isolated local Supabase project.");
  }
  const status = execFileSync(process.execPath, [
    resolve(root, "node_modules/supabase/dist/supabase.js"), "status", "--workdir", root, "--output", "env",
  ], { cwd: root, encoding: "utf8", windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
  const values = new Map<string, string>();
  for (const line of status.split(/\r?\n/)) {
    const match = line.trim().match(/^(?:export\s+)?([A-Z][A-Z0-9_]*)=(.*)$/);
    if (!match) continue;
    let value = match[2].trim();
    if (value.startsWith('"') && value.endsWith('"')) value = JSON.parse(value) as string;
    else if (value.startsWith("'") && value.endsWith("'")) value = value.slice(1, -1);
    values.set(match[1], value);
  }
  const url = values.get("API_URL") ?? "";
  const parsed = new URL(url);
  const secretKey = values.get("SECRET_KEY") ?? values.get("SERVICE_ROLE_KEY") ?? "";
  if (parsed.protocol !== "http:" || parsed.hostname !== "127.0.0.1" || parsed.port !== "56321" || !secretKey) {
    throw new Error("Refusing assistant admin client outside the isolated loopback Supabase API.");
  }
  return createClient(url, secretKey, { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } });
}

function fakeProvider(outputText: string): AssistantProvider {
  return {
    async generate(input) {
      expect(Object.keys(input)).toEqual(["description"]);
      return {
        outputText,
        provider: "openai",
        model: "test-model-2026-09-01",
        inputTokens: 500,
        outputTokens: 80,
      };
    },
    async countMultimodalInputTokens() {
      return 500;
    },
    async generateMultimodal() {
      return {
        outputText,
        provider: "openai",
        model: "test-model-2026-09-01",
        inputTokens: 500,
        outputTokens: 80,
      };
    },
  };
}

function fakeReceiptProvider(outputText: string, failure?: Error) {
  const provider = {
    generate: vi.fn<AssistantProvider["generate"]>(),
    countMultimodalInputTokens: vi.fn(async () => 900),
    generateMultimodal: vi.fn(async () => {
      if (failure) throw failure;
      return {
        outputText,
        provider: "openai" as const,
        model: "test-model-2026-09-01",
        inputTokens: 900,
        outputTokens: 100,
      };
    }),
  };
  return provider as typeof provider & AssistantProvider;
}

describe("AI assistant workflows with local Supabase and an isolated fake provider", () => {
  let scenario: Scenario | undefined;

  afterEach(async () => {
    if (scenario) await scenario.cleanup();
    scenario = undefined;
  });

  it("stores only usage metadata and leaves all financial events unchanged", async () => {
    scenario = await createScenario();
    const adminClient = createLocalAdminClient();
    provisionTestBudget(scenario.userA.id);
    const before = await scenario.userA.client.from("finance_events")
      .select("id", { count: "exact", head: true }).eq("work_id", scenario.workA);
    expect(before.error).toBeNull();

    const draft = await createAssistantDraft(scenario.userA.client, {
      workId: scenario.workA, description, consent: true,
    }, { config, provider: fakeProvider(validOutput), adminClient });

    expect(draft.suggestions[0]).toMatchObject({ name: "Alvenaria de vedação", category: "material", unit: "m2" });
    const logs = await usageTable(scenario.userA.client).from("assistant_requests").select("*")
      .eq("id", await findRequestId(scenario.userA.client, scenario.workA)).single();
    expect(logs.error).toBeNull();
    expect(logs.data).toMatchObject({
      work_id: scenario.workA,
      user_id: scenario.userA.id,
      provider: "openai",
      model: "test-model-2026-09-01",
      status: "succeeded",
      input_characters: description.length,
      input_tokens: 500,
      output_tokens: 80,
    });
    expect(String(logs.data?.actual_cost_usd)).toBe("0.000123");
    expect(logs.data).not.toHaveProperty("description");
    expect(JSON.stringify(logs.data)).not.toContain(description);

    const after = await scenario.userA.client.from("finance_events")
      .select("id", { count: "exact", head: true }).eq("work_id", scenario.workA);
    expect(after.error).toBeNull();
    expect(after.count).toBe(before.count);
  });

  it("rejects a model response containing an ID or financial action and records only invalid-output metadata", async () => {
    scenario = await createScenario();
    const adminClient = createLocalAdminClient();
    provisionTestBudget(scenario.userA.id);
    const before = await scenario.userA.client.from("finance_events")
      .select("id", { count: "exact", head: true }).eq("work_id", scenario.workA);
    const maliciousOutput = JSON.stringify({
      ...JSON.parse(validOutput),
      action: { type: "record_expense", amountCents: "100000" },
    });

    await expect(createAssistantDraft(scenario.userA.client, {
      workId: scenario.workA, description, consent: true,
    }, { config, provider: fakeProvider(maliciousOutput), adminClient })).rejects.toMatchObject<Partial<AssistantWorkflowError>>({ code: "invalid_output" });

    const requestId = await findRequestId(scenario.userA.client, scenario.workA);
    const log = await usageTable(scenario.userA.client).from("assistant_requests").select("*").eq("id", requestId).single();
    expect(log.data).toMatchObject({ status: "invalid_output" });
    expect(String(log.data?.actual_cost_usd)).toBe("0.000123");
    expect(JSON.stringify(log.data)).not.toContain("record_expense");
    const after = await scenario.userA.client.from("finance_events")
      .select("id", { count: "exact", head: true }).eq("work_id", scenario.workA);
    expect(after.count).toBe(before.count);
  });

  it("extracts a receipt and records the actual provider usage before returning", async () => {
    scenario = await createScenario();
    const adminClient = createLocalAdminClient();
    provisionTestBudget(scenario.userA.id);
    const provider = fakeReceiptProvider(validReceiptOutput);

    const extraction = await createReceiptExtraction(
      scenario.userA.client,
      receiptInput(scenario.workA),
      { config, provider, adminClient },
    );

    expect(extraction).toMatchObject({ counterpartyName: "Depósito Silva", totalCents: 15450 });
    expect(provider.countMultimodalInputTokens).toHaveBeenCalledTimes(1);
    expect(provider.generateMultimodal).toHaveBeenCalledTimes(1);
    const log = await usageTable(scenario.userA.client).from("assistant_requests").select("*")
      .eq("id", await findRequestId(scenario.userA.client, scenario.workA)).single();
    expect(log.data).toMatchObject({
      work_id: scenario.workA,
      user_id: scenario.userA.id,
      provider: "openai",
      model: "test-model-2026-09-01",
      status: "succeeded",
      input_characters: 35,
      input_tokens: 900,
      output_tokens: 100,
    });
    expect(String(log.data?.actual_cost_usd)).toBe("0.000195");
    expect(JSON.stringify(log.data)).not.toContain(receiptInput(scenario.workA).imageBase64);
  });

  it("records actual usage when the provider returns invalid receipt JSON", async () => {
    scenario = await createScenario();
    const adminClient = createLocalAdminClient();
    provisionTestBudget(scenario.userA.id);
    const provider = fakeReceiptProvider("not JSON");

    await expect(createReceiptExtraction(scenario.userA.client, receiptInput(scenario.workA), {
      config, provider, adminClient,
    })).rejects.toMatchObject<Partial<AssistantWorkflowError>>({ code: "invalid_output" });

    const log = await usageTable(scenario.userA.client).from("assistant_requests").select("*")
      .eq("id", await findRequestId(scenario.userA.client, scenario.workA)).single();
    expect(log.data).toMatchObject({ status: "invalid_output", input_tokens: 900, output_tokens: 100 });
    expect(String(log.data?.actual_cost_usd)).toBe("0.000195");
  });

  it("keeps a timed-out receipt reservation uncertain with no guessed actual cost", async () => {
    scenario = await createScenario();
    const adminClient = createLocalAdminClient();
    provisionTestBudget(scenario.userA.id);
    const provider = fakeReceiptProvider(validReceiptOutput, new Error("Network timeout"));

    await expect(createReceiptExtraction(scenario.userA.client, receiptInput(scenario.workA), {
      config, provider, adminClient,
    })).rejects.toMatchObject<Partial<AssistantWorkflowError>>({ code: "provider_failed" });

    const log = await usageTable(scenario.userA.client).from("assistant_requests").select("*")
      .eq("id", await findRequestId(scenario.userA.client, scenario.workA)).single();
    expect(log.data).toMatchObject({
      status: "uncertain",
      input_tokens: null,
      output_tokens: null,
      actual_cost_usd: null,
    });
    expect(provider.generateMultimodal).toHaveBeenCalledTimes(1);
  });

  it("allows only one concurrent receipt generation when one reservation fills the budget", async () => {
    scenario = await createScenario();
    const adminClient = createLocalAdminClient();
    provisionTestBudget(scenario.userA.id, 0.0006);
    const provider = fakeReceiptProvider(validReceiptOutput);
    let releaseGeneration!: () => void;
    let signalGenerationStarted!: () => void;
    const generationGate = new Promise<void>((resolve) => { releaseGeneration = resolve; });
    const generationStarted = new Promise<void>((resolve) => { signalGenerationStarted = resolve; });
    provider.generateMultimodal.mockImplementation(async () => {
      signalGenerationStarted();
      await generationGate;
      return {
        outputText: validReceiptOutput,
        provider: "openai",
        model: "test-model-2026-09-01",
        inputTokens: 900,
        outputTokens: 100,
      };
    });

    const firstRequest = createReceiptExtraction(scenario.userA.client, receiptInput(scenario.workA), {
      config, provider, adminClient,
    });
    await generationStarted;
    const secondRequest = createReceiptExtraction(scenario.userA.client, receiptInput(scenario.workA), {
      config, provider, adminClient,
    });
    await expect(secondRequest).rejects.toMatchObject<Partial<AssistantWorkflowError>>({ code: "monthly_budget" });
    releaseGeneration();
    await expect(firstRequest).resolves.toMatchObject({ totalCents: 15450 });

    expect(provider.countMultimodalInputTokens).toHaveBeenCalledTimes(2);
    expect(provider.generateMultimodal).toHaveBeenCalledTimes(1);
    const log = await usageTable(scenario.userA.client).from("assistant_requests").select("*")
      .eq("id", await findRequestId(scenario.userA.client, scenario.workA)).single();
    expect(log.data).toMatchObject({ status: "succeeded" });
    expect(String(log.data?.actual_cost_usd)).toBe("0.000195");
  });

  it("does not count or generate for a foreign work or an absent session", async () => {
    scenario = await createScenario();
    const adminClient = createLocalAdminClient();
    const provider = fakeReceiptProvider(validReceiptOutput);

    await expect(createReceiptExtraction(scenario.userB.client, receiptInput(scenario.workA), {
      config, provider, adminClient,
    })).rejects.toMatchObject<Partial<AssistantWorkflowError>>({ code: "unauthorized" });
    await expect(createReceiptExtraction(scenario.publicClient, receiptInput(scenario.workA), {
      config, provider, adminClient,
    })).rejects.toMatchObject<Partial<AssistantWorkflowError>>({ code: "unauthorized" });

    expect(provider.countMultimodalInputTokens).not.toHaveBeenCalled();
    expect(provider.generateMultimodal).not.toHaveBeenCalled();
  });

  it("rejects another owners work before calling the provider", async () => {
    scenario = await createScenario();
    const adminClient = createLocalAdminClient();
    const generate = vi.fn().mockResolvedValue({ outputText: validOutput, provider: "openai", model: "test-model", inputTokens: 10, outputTokens: 10 });

    await expect(createAssistantDraft(scenario.userB.client, {
      workId: scenario.workA, description, consent: true,
    }, { config, provider: { generate, countMultimodalInputTokens: vi.fn(), generateMultimodal: vi.fn() }, adminClient })).rejects.toMatchObject<Partial<AssistantWorkflowError>>({ code: "unauthorized" });

    expect(generate).not.toHaveBeenCalled();
    const visible = await usageTable(scenario.userB.client).from("assistant_requests").select("*")
      .eq("id", "41000000-0000-4000-8000-000000000099").single();
    expect(visible.data).toBeNull();
  });
});

async function findRequestId(client: SupabaseClient, workId: string): Promise<string> {
  const result = await (client as unknown as {
    from(table: "assistant_requests"): {
      select(columns: "id"): {
        eq(column: "work_id", value: string): {
          order(column: "created_at", options: { ascending: boolean }): {
            limit(count: number): { single(): Promise<{ data: { id: string } | null; error: { message?: string } | null }> };
          };
        };
      };
    };
  }).from("assistant_requests").select("id").eq("work_id", workId)
    .order("created_at", { ascending: false }).limit(1).single();
  if (result.error || !result.data) throw new Error(result.error?.message ?? "Assistant usage row was not recorded.");
  return result.data.id;
}
