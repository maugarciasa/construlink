import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { calculateCostMicrosUsd, estimateInputTokens, usdMicrosToDecimal, type AssistantRuntimeConfig } from "./config-values";
import { assistantDraftSchema, assistantRequestSchema, type AssistantDraft } from "./schemas";
import type { AssistantProvider, AssistantProviderResult } from "./provider-transport";

type RpcResult = { data: unknown; error: { code?: string; message?: string } | null };
type AssistantRpcClient = {
  rpc(name: string, args: Record<string, unknown>): Promise<RpcResult>;
};

export type AssistantWorkflowErrorCode =
  | "invalid_request"
  | "unauthorized"
  | "input_too_long"
  | "not_configured"
  | "monthly_budget"
  | "provider_failed"
  | "invalid_output"
  | "usage_log_failed";

export class AssistantWorkflowError extends Error {
  constructor(readonly code: AssistantWorkflowErrorCode) {
    const messages: Record<AssistantWorkflowErrorCode, string> = {
      invalid_request: "Revise a descrição. Não envie instruções ao assistente nem dados pessoais, bancários ou arquivos.",
      unauthorized: "Entre novamente e confirme que a obra pertence à sua conta.",
      input_too_long: "O conteúdo enviado ultrapassa o limite seguro configurado.",
      not_configured: "O assistente segue offline até que orçamento e configuração sejam aprovados no servidor.",
      monthly_budget: "O limite mensal configurado para o assistente foi atingido.",
      provider_failed: "O assistente está indisponível. Nenhum rascunho foi recebido.",
      invalid_output: "A resposta não passou pela validação. Nenhum dado foi salvo.",
      usage_log_failed: "Não foi possível registrar o uso do assistente. Confira o histórico antes de tentar novamente.",
    };
    super(messages[code]);
    this.name = "AssistantWorkflowError";
  }
}

const providerResultSchema = z.object({
  outputText: z.string().max(50_000),
  provider: z.literal("openai"),
  model: z.string().trim().min(1).max(100),
  inputTokens: z.number().int().min(0).max(20_000),
  outputTokens: z.number().int().min(0).max(4_096),
}).strict();

function rpcClient(client: SupabaseClient): AssistantRpcClient {
  return client as unknown as AssistantRpcClient;
}

async function finishUsage(
  client: SupabaseClient,
  input: {
    userId: string;
    requestId: string;
    status: "succeeded" | "invalid_output" | "uncertain";
    model: string;
    inputTokens: number | null;
    outputTokens: number | null;
    costUsd: string | null;
  },
) {
  const { error } = await rpcClient(client).rpc("finish_assistant_request", {
    p_user_id: input.userId,
    p_request_id: input.requestId,
    p_status: input.status,
    p_model: input.model,
    p_input_tokens: input.inputTokens,
    p_output_tokens: input.outputTokens,
    p_actual_cost_usd: input.costUsd,
  });
  if (error) throw new AssistantWorkflowError("usage_log_failed");
}

export async function createAssistantDraft(
  client: SupabaseClient,
  rawInput: unknown,
  dependencies: {
    config: AssistantRuntimeConfig;
    provider: AssistantProvider;
    adminClient: SupabaseClient;
    now?: () => Date;
  },
): Promise<AssistantDraft> {
  const input = assistantRequestSchema.safeParse(rawInput);
  if (!input.success) throw new AssistantWorkflowError("invalid_request");

  const { data: { user }, error: authError } = await client.auth.getUser();
  if (authError || !user) throw new AssistantWorkflowError("unauthorized");

  const inputTokensEstimate = estimateInputTokens(input.data.description);
  if (inputTokensEstimate > dependencies.config.maxInputTokens) {
    throw new AssistantWorkflowError("input_too_long");
  }
  const reservedCostMicros = calculateCostMicrosUsd(
    dependencies.config.maxInputTokens,
    dependencies.config.maxOutputTokens,
    dependencies.config,
  );
  if (reservedCostMicros > dependencies.config.monthlyBudgetMicrosUsd) {
    throw new AssistantWorkflowError("monthly_budget");
  }

  const requestId = randomUUID();
  const now = dependencies.now?.() ?? new Date();
  const { data: reservation, error: reservationError } = await rpcClient(dependencies.adminClient).rpc("reserve_assistant_request", {
    p_user_id: user.id,
    p_request_id: requestId,
    p_work_id: input.data.workId,
    p_provider: "openai",
    p_model: dependencies.config.model,
    p_input_characters: input.data.description.length,
    p_reserved_cost_usd: usdMicrosToDecimal(reservedCostMicros),
    p_monthly_budget_usd: usdMicrosToDecimal(dependencies.config.monthlyBudgetMicrosUsd),
    p_expires_at: new Date(now.getTime() + 10 * 60_000).toISOString(),
  });
  if (reservationError) {
    if (reservationError.code === "55000") throw new AssistantWorkflowError("monthly_budget");
    if (reservationError.code === "55001") throw new AssistantWorkflowError("not_configured");
    throw new AssistantWorkflowError("unauthorized");
  }
  const reservedId = z.uuid().safeParse(reservation);
  if (!reservedId.success) throw new AssistantWorkflowError("usage_log_failed");

  let providerResponse: AssistantProviderResult;
  try {
    providerResponse = providerResultSchema.parse(await dependencies.provider.generate({
      description: input.data.description,
    }));
  } catch {
    await finishUsage(dependencies.adminClient, {
      userId: user.id,
      requestId: reservedId.data,
      status: "uncertain",
      model: dependencies.config.model,
      inputTokens: null,
      outputTokens: null,
      costUsd: null,
    });
    throw new AssistantWorkflowError("provider_failed");
  }

  if (
    providerResponse.model !== dependencies.config.model
    && !providerResponse.model.startsWith(`${dependencies.config.model}-`)
  ) {
    await finishUsage(dependencies.adminClient, {
      userId: user.id,
      requestId: reservedId.data,
      status: "uncertain",
      model: providerResponse.model,
      inputTokens: providerResponse.inputTokens,
      outputTokens: providerResponse.outputTokens,
      costUsd: null,
    });
    throw new AssistantWorkflowError("provider_failed");
  }

  const actualCostMicros = calculateCostMicrosUsd(
    providerResponse.inputTokens,
    providerResponse.outputTokens,
    dependencies.config,
  );
  let parsedOutput: unknown;
  try {
    parsedOutput = JSON.parse(providerResponse.outputText) as unknown;
  } catch {
    await finishUsage(dependencies.adminClient, {
      userId: user.id,
      requestId: reservedId.data,
      status: "invalid_output",
      model: providerResponse.model,
      inputTokens: providerResponse.inputTokens,
      outputTokens: providerResponse.outputTokens,
      costUsd: usdMicrosToDecimal(actualCostMicros),
    });
    throw new AssistantWorkflowError("invalid_output");
  }

  const draft = assistantDraftSchema.safeParse(parsedOutput);
  if (!draft.success) {
    await finishUsage(dependencies.adminClient, {
      userId: user.id,
      requestId: reservedId.data,
      status: "invalid_output",
      model: providerResponse.model,
      inputTokens: providerResponse.inputTokens,
      outputTokens: providerResponse.outputTokens,
      costUsd: usdMicrosToDecimal(actualCostMicros),
    });
    throw new AssistantWorkflowError("invalid_output");
  }

  await finishUsage(dependencies.adminClient, {
    userId: user.id,
    requestId: reservedId.data,
    status: "succeeded",
    model: providerResponse.model,
    inputTokens: providerResponse.inputTokens,
    outputTokens: providerResponse.outputTokens,
    costUsd: usdMicrosToDecimal(actualCostMicros),
  });
  return draft.data;
}
