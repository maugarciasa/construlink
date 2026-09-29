export interface AssistantRuntimeConfig {
  model: string;
  monthlyBudgetMicrosUsd: bigint;
  inputRateMicrosUsdPerMillion: bigint;
  outputRateMicrosUsdPerMillion: bigint;
  maxInputTokens: number;
  maxOutputTokens: number;
}

export interface ConfiguredAssistantRuntime extends AssistantRuntimeConfig {
  apiKey: string;
}

const MICROS_PER_USD = BigInt(1_000_000);

function parseUsdMicros(value: string | undefined): bigint | null {
  if (!value || !/^\d{1,6}(?:\.\d{1,6})?$/.test(value)) return null;
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole) * MICROS_PER_USD + BigInt(fraction.padEnd(6, "0"));
}

function parseBoundedInteger(value: string | undefined, maximum: number): number | null {
  if (!value || !/^\d+$/.test(value)) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 && parsed <= maximum ? parsed : null;
}

export function readAssistantConfigValues(environment: Record<string, string | undefined>): ConfiguredAssistantRuntime | null {
  const supabaseSecretKey = environment.SUPABASE_SECRET_KEY?.trim();
  const apiKey = environment.OPENAI_API_KEY?.trim();
  const model = environment.CONSTRULINK_AI_MODEL?.trim();
  const monthlyBudgetMicrosUsd = parseUsdMicros(environment.CONSTRULINK_AI_MONTHLY_BUDGET_USD);
  const inputRateMicrosUsdPerMillion = parseUsdMicros(environment.CONSTRULINK_AI_INPUT_USD_PER_MILLION_TOKENS);
  const outputRateMicrosUsdPerMillion = parseUsdMicros(environment.CONSTRULINK_AI_OUTPUT_USD_PER_MILLION_TOKENS);
  const maxInputTokens = parseBoundedInteger(environment.CONSTRULINK_AI_MAX_INPUT_TOKENS, 20_000);
  const maxOutputTokens = parseBoundedInteger(environment.CONSTRULINK_AI_MAX_OUTPUT_TOKENS, 4_096);

  if (
    !supabaseSecretKey || supabaseSecretKey.length > 512
    || !apiKey || apiKey.length > 512
    || !model || model.length > 100
    || monthlyBudgetMicrosUsd === null || monthlyBudgetMicrosUsd <= BigInt(0)
    || inputRateMicrosUsdPerMillion === null || inputRateMicrosUsdPerMillion <= BigInt(0)
    || outputRateMicrosUsdPerMillion === null || outputRateMicrosUsdPerMillion <= BigInt(0)
    || maxInputTokens === null || maxOutputTokens === null
  ) return null;

  return {
    apiKey,
    model,
    monthlyBudgetMicrosUsd,
    inputRateMicrosUsdPerMillion,
    outputRateMicrosUsdPerMillion,
    maxInputTokens,
    maxOutputTokens,
  };
}

export function usdMicrosToDecimal(value: bigint): string {
  const whole = value / MICROS_PER_USD;
  const fraction = (value % MICROS_PER_USD).toString().padStart(6, "0");
  return `${whole}.${fraction}`;
}

export function calculateCostMicrosUsd(
  inputTokens: number,
  outputTokens: number,
  config: Pick<AssistantRuntimeConfig, "inputRateMicrosUsdPerMillion" | "outputRateMicrosUsdPerMillion">,
): bigint {
  const numerator = BigInt(inputTokens) * config.inputRateMicrosUsdPerMillion
    + BigInt(outputTokens) * config.outputRateMicrosUsdPerMillion;
  return (numerator + BigInt(999_999)) / MICROS_PER_USD;
}

export function estimateInputTokens(description: string): number {
  return 500 + new TextEncoder().encode(description).byteLength;
}
