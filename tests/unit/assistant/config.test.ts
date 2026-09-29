import { describe, expect, it } from "vitest";
import { calculateCostMicrosUsd, estimateInputTokens, readAssistantConfigValues, usdMicrosToDecimal } from "../../../src/modules/assistant/config-values";

const completeEnvironment = {
  SUPABASE_SECRET_KEY: "unit-test-sentinel-not-a-credential",
  OPENAI_API_KEY: "unit-test-sentinel-not-a-credential",
  CONSTRULINK_AI_MODEL: "test-model",
  CONSTRULINK_AI_MONTHLY_BUDGET_USD: "3.5",
  CONSTRULINK_AI_INPUT_USD_PER_MILLION_TOKENS: "0.15",
  CONSTRULINK_AI_OUTPUT_USD_PER_MILLION_TOKENS: "0.6",
  CONSTRULINK_AI_MAX_INPUT_TOKENS: "2000",
  CONSTRULINK_AI_MAX_OUTPUT_TOKENS: "500",
};

describe("assistant server configuration", () => {
  it("keeps the feature offline unless every required budget and provider setting exists", () => {
    expect(readAssistantConfigValues({})).toBeNull();
    expect(readAssistantConfigValues({ ...completeEnvironment, SUPABASE_SECRET_KEY: "" })).toBeNull();
    expect(readAssistantConfigValues({ ...completeEnvironment, OPENAI_API_KEY: "" })).toBeNull();
    expect(readAssistantConfigValues({ ...completeEnvironment, CONSTRULINK_AI_MONTHLY_BUDGET_USD: "" })).toBeNull();
    expect(readAssistantConfigValues({ ...completeEnvironment, CONSTRULINK_AI_INPUT_USD_PER_MILLION_TOKENS: "NaN" })).toBeNull();
  });

  it("rejects token limits outside hard request bounds", () => {
    expect(readAssistantConfigValues({ ...completeEnvironment, CONSTRULINK_AI_MAX_INPUT_TOKENS: "20001" })).toBeNull();
    expect(readAssistantConfigValues({ ...completeEnvironment, CONSTRULINK_AI_MAX_OUTPUT_TOKENS: "4097" })).toBeNull();
  });

  it("calculates a conservative fixed-point cost without floating-point money", () => {
    const config = readAssistantConfigValues(completeEnvironment);
    expect(config).not.toBeNull();
    expect(calculateCostMicrosUsd(500_000, 500_000, config!)).toBe(BigInt(375_000));
    expect(usdMicrosToDecimal(BigInt(375_000))).toBe("0.375000");
  });

  it("includes fixed provider instructions in the input-token bound", () => {
    expect(estimateInputTokens("x".repeat(300))).toBe(800);
  });
});
