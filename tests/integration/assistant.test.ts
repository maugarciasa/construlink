import { afterEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { createAssistantDraft, AssistantWorkflowError } from "../../src/modules/assistant/workflows";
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

function provisionTestBudget(userId: string) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(userId)) {
    throw new Error("Refusing an invalid assistant-budget fixture ID.");
  }
  const root = process.cwd();
  if (!readFileSync(resolve(root, "supabase/config.toml"), "utf8").includes(`project_id = "${LOCAL_PROJECT_ID}"`)) {
    throw new Error("Refusing assistant-budget setup outside the isolated local Supabase project.");
  }
  const sql = `insert into app_private.assistant_monthly_budgets (user_id, monthly_budget_usd) values ('${userId}'::uuid, 1.000000) on conflict (user_id) do update set monthly_budget_usd = excluded.monthly_budget_usd;`;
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

describe("AI draft assistant with local Supabase and an isolated fake provider", () => {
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

  it("rejects another owners work before calling the provider", async () => {
    scenario = await createScenario();
    const adminClient = createLocalAdminClient();
    const generate = vi.fn().mockResolvedValue({ outputText: validOutput, provider: "openai", model: "test-model", inputTokens: 10, outputTokens: 10 });

    await expect(createAssistantDraft(scenario.userB.client, {
      workId: scenario.workA, description, consent: true,
    }, { config, provider: { generate, generateMultimodal: vi.fn() }, adminClient })).rejects.toMatchObject<Partial<AssistantWorkflowError>>({ code: "unauthorized" });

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
