import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { AssistantRuntimeConfig } from "../../../src/modules/assistant/config-values";
import type { AssistantProvider } from "../../../src/modules/assistant/provider-transport";
import { AssistantWorkflowError } from "../../../src/modules/assistant/workflows";
import { createReceiptExtraction } from "../../../src/modules/assistant/receipt-workflow";

const userId = "11000000-0000-4000-8000-000000000001";
const workId = "21000000-0000-4000-8000-000000000001";
const requestId = "41000000-0000-4000-8000-000000000001";
const prompt = "Extraia os dados deste comprovante.";
const config: AssistantRuntimeConfig = {
  model: "test-model",
  monthlyBudgetMicrosUsd: BigInt(1_000_000),
  inputRateMicrosUsdPerMillion: BigInt(150_000),
  outputRateMicrosUsdPerMillion: BigInt(600_000),
  maxInputTokens: 2_000,
  maxOutputTokens: 500,
};
const input = { workId, imageBase64: "ZmFrZS1pbWFnZS1ieXRlcw==", mimeType: "image/jpeg", scopeItems: [] };
const validOutput = JSON.stringify({
  counterpartyName: "Depósito Silva",
  counterpartyDocument: null,
  issueDate: "2026-10-01",
  totalCents: 15450,
  items: [{ description: "Saco de cimento", quantity: 3, unit: "sc", unitPriceCents: 3500, totalCents: 10500 }],
  notes: "",
});

function testClient(options: { userId?: string | null; workExists?: boolean } = {}) {
  const order: string[] = [];
  const getUser = vi.fn(async () => ({
    data: { user: options.userId === null ? null : { id: options.userId ?? userId } },
    error: options.userId === null ? new Error("No session") : null,
  }));
  const maybeSingle = vi.fn(async () => ({
    data: options.workExists === false ? null : { id: workId },
    error: null,
  }));
  const client = {
    auth: { getUser },
    from: vi.fn(() => ({ select: vi.fn(() => ({ eq: vi.fn(() => ({ maybeSingle })) })) })),
  } as unknown as SupabaseClient;
  const rpc = vi.fn(async (name: string, args: Record<string, unknown>): Promise<{ data: unknown; error: unknown }> => {
    void args;
    order.push(name);
    return { data: name === "reserve_assistant_request" ? requestId : true, error: null };
  });
  const adminClient = { rpc } as unknown as SupabaseClient;
  return { client, adminClient, rpc, getUser, maybeSingle, order };
}

function testProvider(options: { outputText?: string; count?: number; countFailure?: Error; failure?: Error; order?: string[] } = {}) {
  const provider = {
    generate: vi.fn(),
    countMultimodalInputTokens: vi.fn(async () => {
      options.order?.push("count");
      if (options.countFailure) throw options.countFailure;
      return options.count ?? 1200;
    }),
    generateMultimodal: vi.fn(async () => {
      options.order?.push("generate");
      if (options.failure) throw options.failure;
      return {
        outputText: options.outputText ?? validOutput,
        provider: "openai" as const,
        model: "test-model-2026-09-01",
        inputTokens: 900,
        outputTokens: 100,
      };
    }),
  };
  return provider as AssistantProvider & {
    countMultimodalInputTokens: typeof provider.countMultimodalInputTokens;
  };
}

describe("receipt extraction budget workflow", () => {
  it("counts the fixed prompt, reserves worst-case cost, generates, then records actual usage before returning", async () => {
    const order: string[] = [];
    const { client, adminClient, rpc } = testClient();
    const provider = testProvider({ order });

    const result = await createReceiptExtraction(client, input, { config, provider, adminClient });

    expect(result.totalCents).toBe(15450);
    expect(order).toEqual(["count", "generate"]);
    expect(rpc.mock.calls.map(([name]) => name)).toEqual(["reserve_assistant_request", "finish_assistant_request"]);
    expect(rpc.mock.calls[0]?.[1]).toMatchObject({
      p_user_id: userId,
      p_work_id: workId,
      p_input_characters: 35,
      p_reserved_cost_usd: "0.000600",
      p_monthly_budget_usd: "1.000000",
    });
    expect(provider.countMultimodalInputTokens).toHaveBeenCalledWith({
      description: prompt,
      imageBase64: input.imageBase64,
      mimeType: input.mimeType,
    });
    expect(provider.generateMultimodal).toHaveBeenCalledWith({
      description: prompt,
      imageBase64: input.imageBase64,
      mimeType: input.mimeType,
    });
    expect(rpc.mock.calls[1]?.[1]).toMatchObject({
      p_status: "succeeded",
      p_model: "test-model-2026-09-01",
      p_input_tokens: 900,
      p_output_tokens: 100,
      p_actual_cost_usd: "0.000195",
    });
  });

  it("blocks a request whose worst-case reservation is larger than its configured budget before counting", async () => {
    const { client, adminClient, rpc } = testClient();
    const provider = testProvider();

    await expect(createReceiptExtraction(client, input, {
      config: { ...config, monthlyBudgetMicrosUsd: BigInt(500) }, provider, adminClient,
    })).rejects.toMatchObject<Partial<AssistantWorkflowError>>({ code: "monthly_budget" });

    expect(provider.countMultimodalInputTokens).not.toHaveBeenCalled();
    expect(provider.generateMultimodal).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });

  it("does not generate when the atomic reservation reports an exhausted monthly budget", async () => {
    const { client, adminClient, rpc } = testClient();
    rpc.mockImplementationOnce(async () => ({ data: null, error: { code: "55000" } }));
    const provider = testProvider();

    await expect(createReceiptExtraction(client, input, { config, provider, adminClient }))
      .rejects.toMatchObject<Partial<AssistantWorkflowError>>({ code: "monthly_budget" });

    expect(provider.countMultimodalInputTokens).toHaveBeenCalledTimes(1);
    expect(provider.generateMultimodal).not.toHaveBeenCalled();
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("does not generate when no monthly budget is provisioned", async () => {
    const { client, adminClient, rpc } = testClient();
    rpc.mockImplementationOnce(async () => ({ data: null, error: { code: "55001" } }));
    const provider = testProvider();

    await expect(createReceiptExtraction(client, input, { config, provider, adminClient }))
      .rejects.toMatchObject<Partial<AssistantWorkflowError>>({ code: "not_configured" });

    expect(provider.countMultimodalInputTokens).toHaveBeenCalledTimes(1);
    expect(provider.generateMultimodal).not.toHaveBeenCalled();
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("does not reserve or generate when token counting is unavailable", async () => {
    const { client, adminClient, rpc } = testClient();
    const provider = testProvider({ countFailure: new Error("count endpoint unavailable") });

    await expect(createReceiptExtraction(client, input, { config, provider, adminClient }))
      .rejects.toMatchObject<Partial<AssistantWorkflowError>>({ code: "provider_failed" });

    expect(rpc).not.toHaveBeenCalled();
    expect(provider.generateMultimodal).not.toHaveBeenCalled();
  });

  it("rejects counted multimodal input above the configured token ceiling before reserving or generating", async () => {
    const { client, adminClient, rpc } = testClient();
    const provider = testProvider({ count: 2001 });

    await expect(createReceiptExtraction(client, input, { config, provider, adminClient }))
      .rejects.toMatchObject<Partial<AssistantWorkflowError>>({ code: "input_too_long" });

    expect(rpc).not.toHaveBeenCalled();
    expect(provider.generateMultimodal).not.toHaveBeenCalled();
  });

  it("does not count or generate for an absent session or a work the user cannot read", async () => {
    const unauthenticated = testClient({ userId: null });
    const unauthenticatedProvider = testProvider();
    await expect(createReceiptExtraction(unauthenticated.client, input, {
      config, provider: unauthenticatedProvider, adminClient: unauthenticated.adminClient,
    })).rejects.toMatchObject<Partial<AssistantWorkflowError>>({ code: "unauthorized" });
    expect(unauthenticatedProvider.countMultimodalInputTokens).not.toHaveBeenCalled();
    expect(unauthenticatedProvider.generateMultimodal).not.toHaveBeenCalled();

    const foreignWork = testClient({ workExists: false });
    const foreignProvider = testProvider();
    await expect(createReceiptExtraction(foreignWork.client, input, {
      config, provider: foreignProvider, adminClient: foreignWork.adminClient,
    })).rejects.toMatchObject<Partial<AssistantWorkflowError>>({ code: "unauthorized" });
    expect(foreignProvider.countMultimodalInputTokens).not.toHaveBeenCalled();
    expect(foreignProvider.generateMultimodal).not.toHaveBeenCalled();
    expect(foreignWork.rpc).not.toHaveBeenCalled();
  });

  it("keeps a reservation uncertain if generation times out after the request was sent", async () => {
    const { client, adminClient, rpc } = testClient();
    const provider = testProvider({ failure: new Error("Network timeout") });

    await expect(createReceiptExtraction(client, input, { config, provider, adminClient }))
      .rejects.toMatchObject<Partial<AssistantWorkflowError>>({ code: "provider_failed" });

    expect(rpc.mock.calls.map(([name]) => name)).toEqual(["reserve_assistant_request", "finish_assistant_request"]);
    expect(rpc.mock.calls[1]?.[1]).toMatchObject({
      p_status: "uncertain",
      p_model: "test-model",
      p_input_tokens: null,
      p_output_tokens: null,
      p_actual_cost_usd: null,
    });
  });

  it("records provider usage when extracted JSON is invalid", async () => {
    const { client, adminClient, rpc } = testClient();
    const provider = testProvider({ outputText: "not JSON" });

    await expect(createReceiptExtraction(client, input, { config, provider, adminClient }))
      .rejects.toMatchObject<Partial<AssistantWorkflowError>>({ code: "invalid_output" });

    expect(rpc.mock.calls[1]?.[1]).toMatchObject({
      p_status: "invalid_output",
      p_input_tokens: 900,
      p_output_tokens: 100,
      p_actual_cost_usd: "0.000195",
    });
  });

  it("does not return a successful extraction when usage finalization fails", async () => {
    const { client, adminClient, rpc } = testClient();
    rpc.mockImplementationOnce(async (name) => ({ data: name === "reserve_assistant_request" ? requestId : null, error: null }));
    rpc.mockImplementationOnce(async () => ({ data: null, error: { code: "08006" } }));
    const provider = testProvider();

    await expect(createReceiptExtraction(client, input, { config, provider, adminClient }))
      .rejects.toMatchObject<Partial<AssistantWorkflowError>>({ code: "usage_log_failed" });
    expect(provider.generateMultimodal).toHaveBeenCalledTimes(1);
  });
});
