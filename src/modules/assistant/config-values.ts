export interface ScanConfig {
  apiKey: string;
  model: string;
  maxOutputTokens: number;
}

const DEFAULT_MAX_OUTPUT_TOKENS = 1_024;

function parseBoundedInteger(value: string | undefined, maximum: number): number | null {
  if (!value || !/^\d+$/.test(value)) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 && parsed <= maximum ? parsed : null;
}

/** Scanner is offline (null) unless an API key and model are configured. */
export function readScanConfigValues(environment: Record<string, string | undefined>): ScanConfig | null {
  const apiKey = environment.OPENAI_API_KEY?.trim();
  const model = environment.CONSTRULINK_AI_MODEL?.trim();
  if (!apiKey || apiKey.length > 512 || !model || model.length > 100) return null;
  return {
    apiKey,
    model,
    maxOutputTokens: parseBoundedInteger(environment.CONSTRULINK_AI_MAX_OUTPUT_TOKENS, 4_096) ?? DEFAULT_MAX_OUTPUT_TOKENS,
  };
}
