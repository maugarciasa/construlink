import "server-only";

import type { readScanConfig } from "./config";
import { createOpenAiProvider, createOpenRouterProvider, type AssistantProvider } from "./provider";

export function buildProviders(config: NonNullable<ReturnType<typeof readScanConfig>>): AssistantProvider[] {
  const { openai, openrouter, maxOutputTokens } = config;
  return [
    ...(openai ? [createOpenAiProvider({ ...openai, maxOutputTokens })] : []),
    ...(openrouter ? [createOpenRouterProvider({ ...openrouter, maxOutputTokens })] : []),
  ];
}
