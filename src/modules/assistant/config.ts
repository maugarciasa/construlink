import "server-only";
import { readAssistantConfigValues } from "./config-values";

export {
  calculateCostMicrosUsd,
  estimateInputTokens,
  usdMicrosToDecimal,
  type AssistantRuntimeConfig,
  type ConfiguredAssistantRuntime,
} from "./config-values";

export function readAssistantConfig() {
  return readAssistantConfigValues(process.env);
}
