import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  calculateCostMicrosUsd,
  usdMicrosToDecimal,
  type AssistantRuntimeConfig,
} from "./config-values";
import { AssistantWorkflowError } from "./workflows";
import type { AssistantProvider, AssistantProviderResult } from "./provider-transport";
import { parseReceiptExtraction, type ScopeItemCandidate } from "./receipt-scanner";
import type { ReceiptExtractionOutput } from "./schemas";

const RECEIPT_PROMPT = "Extraia os dados deste comprovante.";
const MAX_RECEIPT_BASE64_LENGTH = 21 * 1024 * 1024;

const receiptRequestSchema = z.object({
  workId: z.uuid(),
  imageBase64: z.string().min(1).max(MAX_RECEIPT_BASE64_LENGTH),
  mimeType: z.enum(["image/jpeg", "image/png", "image/webp", "application/pdf"]),
  scopeItems: z.array(z.object({
    id: z.uuid(),
    name: z.string().min(1).max(500),
    unit: z.string().max(100).optional(),
  })).max(10_000).optional(),
}).strict();

const providerResultSchema = z.object({
  outputText: z.string().max(50_000),
  provider: z.literal("openai"),
  model: z.string().trim().min(1).max(100),
  inputTokens: z.number().int().min(0).max(20_000),
  outputTokens: z.number().int().min(0).max(4_096),
}).strict();

type RpcResult = { data: unknown; error: { code?: string; message?: string } | null };
type AssistantRpcClient = { rpc(name: string, args: Record<string, unknown>): Promise<RpcResult> };

function rpcClient(client: SupabaseClient): AssistantRpcClient {
  return client as unknown as AssistantRpcClient;
}

async function finishReceiptUsage(
  adminClient: SupabaseClient,
  input: {
    userId: string;
    requestId: string;
    status: "succeeded" | "invalid_output" | "uncertain";
    model: string;
    inputTokens: number | null;
    outputTokens: number | null;
    costUsd: string | null;
  },
): Promise<void> {
  const { data, error } = await rpcClient(adminClient).rpc("finish_assistant_request", {
    p_user_id: input.userId,
    p_request_id: input.requestId,
    p_status: input.status,
    p_model: input.model,
    p_input_tokens: input.inputTokens,
    p_output_tokens: input.outputTokens,
    p_actual_cost_usd: input.costUsd,
  });
  if (error || data !== true) throw new AssistantWorkflowError("usage_log_failed");
}

export interface ReceiptExtractionInput {
  workId: string;
  imageBase64: string;
  mimeType: "image/jpeg" | "image/png" | "image/webp" | "application/pdf";
  scopeItems?: ScopeItemCandidate[];
}

export async function createReceiptExtraction(
  client: SupabaseClient,
  rawInput: unknown,
  dependencies: {
    config: AssistantRuntimeConfig;
    provider: AssistantProvider;
    adminClient: SupabaseClient;
    now?: () => Date;
  },
): Promise<ReceiptExtractionOutput> {
  const parsedInput = receiptRequestSchema.safeParse(rawInput);
  if (!parsedInput.success) throw new AssistantWorkflowError("invalid_request");
  const input = parsedInput.data as ReceiptExtractionInput;

  const { data: { user }, error: authError } = await client.auth.getUser();
  if (authError || !user) throw new AssistantWorkflowError("unauthorized");

  const { data: work, error: workError } = await client
    .from("works")
    .select("id")
    .eq("id", input.workId)
    .maybeSingle();
  if (workError || !work) throw new AssistantWorkflowError("unauthorized");

  const reservedCostMicros = calculateCostMicrosUsd(
    dependencies.config.maxInputTokens,
    dependencies.config.maxOutputTokens,
    dependencies.config,
  );
  if (reservedCostMicros > dependencies.config.monthlyBudgetMicrosUsd) {
    throw new AssistantWorkflowError("monthly_budget");
  }

  let countedInputTokens: number;
  try {
    countedInputTokens = z.number().int().positive().max(Number.MAX_SAFE_INTEGER)
      .parse(await dependencies.provider.countMultimodalInputTokens({
        description: RECEIPT_PROMPT,
        imageBase64: input.imageBase64,
        mimeType: input.mimeType,
      }));
  } catch {
    throw new AssistantWorkflowError("provider_failed");
  }
  if (countedInputTokens > dependencies.config.maxInputTokens) {
    throw new AssistantWorkflowError("input_too_long");
  }

  const requestId = randomUUID();
  const now = dependencies.now?.() ?? new Date();
  const { data: reservation, error: reservationError } = await rpcClient(dependencies.adminClient).rpc(
    "reserve_assistant_request",
    {
      p_user_id: user.id,
      p_request_id: requestId,
      p_work_id: input.workId,
      p_provider: "openai",
      p_model: dependencies.config.model,
      p_input_characters: RECEIPT_PROMPT.length,
      p_reserved_cost_usd: usdMicrosToDecimal(reservedCostMicros),
      p_monthly_budget_usd: usdMicrosToDecimal(dependencies.config.monthlyBudgetMicrosUsd),
      p_expires_at: new Date(now.getTime() + 10 * 60_000).toISOString(),
    },
  );
  if (reservationError) {
    if (reservationError.code === "55000") throw new AssistantWorkflowError("monthly_budget");
    if (reservationError.code === "55001") throw new AssistantWorkflowError("not_configured");
    throw new AssistantWorkflowError("unauthorized");
  }
  const reservedId = z.uuid().safeParse(reservation);
  if (!reservedId.success) throw new AssistantWorkflowError("usage_log_failed");

  let providerResponse: AssistantProviderResult;
  try {
    providerResponse = providerResultSchema.parse(await dependencies.provider.generateMultimodal({
      description: RECEIPT_PROMPT,
      imageBase64: input.imageBase64,
      mimeType: input.mimeType,
    }));
  } catch {
    await finishReceiptUsage(dependencies.adminClient, {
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
    await finishReceiptUsage(dependencies.adminClient, {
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
  let extraction: ReceiptExtractionOutput;
  try {
    extraction = parseReceiptExtraction(providerResponse.outputText, input.scopeItems);
  } catch {
    await finishReceiptUsage(dependencies.adminClient, {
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

  await finishReceiptUsage(dependencies.adminClient, {
    userId: user.id,
    requestId: reservedId.data,
    status: "succeeded",
    model: providerResponse.model,
    inputTokens: providerResponse.inputTokens,
    outputTokens: providerResponse.outputTokens,
    costUsd: usdMicrosToDecimal(actualCostMicros),
  });
  return extraction;
}
