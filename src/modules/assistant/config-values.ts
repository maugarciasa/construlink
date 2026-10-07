export interface ProviderKey {
  apiKey: string;
  model: string;
}

export interface ScanConfig {
  openai?: ProviderKey;
  openrouter?: ProviderKey;
  /** Speech-to-text model; transcription always goes through OpenAI. */
  transcribeModel: string;
  maxOutputTokens: number;
}

const DEFAULT_MAX_OUTPUT_TOKENS = 1_024;
const DEFAULT_TRANSCRIBE_MODEL = "gpt-4o-mini-transcribe";

function parseBoundedInteger(value: string | undefined, maximum: number): number | null {
  if (!value || !/^\d+$/.test(value)) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 && parsed <= maximum ? parsed : null;
}

function readProvider(apiKey: string | undefined, model: string | undefined): ProviderKey | undefined {
  const key = apiKey?.trim();
  const name = model?.trim();
  return key && key.length <= 512 && name && name.length <= 100 ? { apiKey: key, model: name } : undefined;
}

/** Scanner is offline (null) unless at least one provider has both key and model. */
export function readScanConfigValues(environment: Record<string, string | undefined>): ScanConfig | null {
  const openai = readProvider(environment.OPENAI_API_KEY, environment.CONSTRULINK_AI_MODEL);
  const openrouter = readProvider(environment.OPENROUTER_API_KEY, environment.CONSTRULINK_OPENROUTER_MODEL);
  if (!openai && !openrouter) return null;
  return {
    openai,
    openrouter,
    transcribeModel: environment.CONSTRULINK_TRANSCRIBE_MODEL?.trim().slice(0, 100) || DEFAULT_TRANSCRIBE_MODEL,
    maxOutputTokens: parseBoundedInteger(environment.CONSTRULINK_AI_MAX_OUTPUT_TOKENS, 4_096) ?? DEFAULT_MAX_OUTPUT_TOKENS,
  };
}
