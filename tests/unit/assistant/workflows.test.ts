import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { AssistantWorkflowError, createAssistantDraft } from "../../../src/modules/assistant/workflows";
import type { AssistantRuntimeConfig } from "../../../src/modules/assistant/config-values";
import type { AssistantProvider } from "../../../src/modules/assistant/provider-transport";

const config: AssistantRuntimeConfig = {
  model: "test-model",
  monthlyBudgetMicrosUsd: BigInt(1_000_000),
  inputRateMicrosUsdPerMillion: BigInt(150_000),
  outputRateMicrosUsdPerMillion: BigInt(600_000),
  maxInputTokens: 2_000,
  maxOutputTokens: 500,
};

const input = {
  workId: "21000000-0000-4000-8000-000000000001",
  description: "Planejar itens gerais para a etapa de vedação.",
  consent: true,
};
const validOutput = JSON.stringify({
  summary: "Rascunho geral.",
  assumptions: ["Quantidades não informadas."],
  suggestions: [{ name: "Alvenaria", category: "material", stage: "Vedação", unit: "m2", rationale: "Conferir projeto." }],
});

function testClient() {
  const rpc = vi.fn(async (name: string, args: Record<string, unknown>) => {
    void args;
    return {
      data: name === "reserve_assistant_request" ? "41000000-0000-4000-8000-000000000001" : true,
      error: null,
    };
  });
  const client = {
    auth: { getUser: vi.fn(async () => ({ data: { user: { id: "11000000-0000-4000-8000-000000000001" } }, error: null })) },
  } as unknown as SupabaseClient;
  const adminClient = { rpc } as unknown as SupabaseClient;
  return { client, adminClient, rpc };
}

function testProvider(outputText = validOutput): AssistantProvider {
  return {
    async generate() {
      return { outputText, provider: "openai", model: "test-model-2026-09-01", inputTokens: 500, outputTokens: 80 };
    },
    async countMultimodalInputTokens() {
      return 500;
    },
    async generateMultimodal() {
      return { outputText, provider: "openai", model: "test-model-2026-09-01", inputTokens: 500, outputTokens: 80 };
    },
  };
}

describe("assistant draft workflow", () => {
  it("requires consent and rejects extra client commands before any provider or database request", async () => {
    const { client, adminClient, rpc } = testClient();
    const provider = {
      generate: vi.fn<AssistantProvider["generate"]>(),
      countMultimodalInputTokens: vi.fn<AssistantProvider["countMultimodalInputTokens"]>(),
      generateMultimodal: vi.fn<AssistantProvider["generateMultimodal"]>(),
    };

    await expect(createAssistantDraft(client, { ...input, consent: false }, { config, provider, adminClient }))
      .rejects.toMatchObject<Partial<AssistantWorkflowError>>({ code: "invalid_request" });
    await expect(createAssistantDraft(client, { ...input, action: "record_expense" }, { config, provider, adminClient }))
      .rejects.toMatchObject<Partial<AssistantWorkflowError>>({ code: "invalid_request" });

    expect(rpc).not.toHaveBeenCalled();
    expect(provider.generate).not.toHaveBeenCalled();
  });

  it("reserves budget before the fake provider and writes metadata only after strict validation", async () => {
    const { client, adminClient, rpc } = testClient();
    const provider = testProvider();

    const result = await createAssistantDraft(client, input, { config, provider, adminClient });

    expect(result.suggestions[0]?.name).toBe("Alvenaria");
    expect(rpc.mock.calls.map(([name]) => name)).toEqual(["reserve_assistant_request", "finish_assistant_request"]);
    expect(rpc.mock.calls[0]?.[1]).toMatchObject({
      p_user_id: "11000000-0000-4000-8000-000000000001",
      p_work_id: input.workId,
      p_monthly_budget_usd: "1.000000",
      p_reserved_cost_usd: "0.000600",
    });
    expect(JSON.stringify(rpc.mock.calls)).not.toContain(input.description);
    expect(rpc.mock.calls[1]?.[1]).toMatchObject({
      p_status: "succeeded",
      p_model: "test-model-2026-09-01",
      p_input_tokens: 500,
      p_output_tokens: 80,
      p_actual_cost_usd: "0.000123",
    });
  });

  it("holds the reserved budget and discards a model response with extra financial fields", async () => {
    const { client, adminClient, rpc } = testClient();
    const responseWithAction = JSON.stringify({
      ...JSON.parse(validOutput),
      action: { type: "record_expense", amountCents: "100000" },
    });

    await expect(createAssistantDraft(client, input, { config, provider: testProvider(responseWithAction), adminClient }))
      .rejects.toMatchObject<Partial<AssistantWorkflowError>>({ code: "invalid_output" });

    expect(rpc.mock.calls[1]?.[1]).toMatchObject({ p_status: "invalid_output", p_actual_cost_usd: "0.000123" });
    expect(JSON.stringify(rpc.mock.calls)).not.toContain("record_expense");
  });

  it("rejects input above the configured token budget before reserving or calling the provider", async () => {
    const { client, adminClient, rpc } = testClient();
    const provider = {
      generate: vi.fn<AssistantProvider["generate"]>(),
      countMultimodalInputTokens: vi.fn<AssistantProvider["countMultimodalInputTokens"]>(),
      generateMultimodal: vi.fn<AssistantProvider["generateMultimodal"]>(),
    };
    const smallInputLimit = { ...config, maxInputTokens: 400 };

    await expect(createAssistantDraft(client, input, { config: smallInputLimit, provider, adminClient }))
      .rejects.toMatchObject<Partial<AssistantWorkflowError>>({ code: "input_too_long" });

    expect(rpc).not.toHaveBeenCalled();
    expect(provider.generate).not.toHaveBeenCalled();
  });
});
