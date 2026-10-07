import { describe, expect, it } from "vitest";
import { readScanConfigValues } from "@/modules/assistant/config-values";

describe("readScanConfigValues", () => {
  it("is offline without any complete provider", () => {
    expect(readScanConfigValues({})).toBeNull();
    expect(readScanConfigValues({ OPENAI_API_KEY: "k" })).toBeNull();
    expect(readScanConfigValues({ CONSTRULINK_AI_MODEL: "m" })).toBeNull();
    expect(readScanConfigValues({ OPENROUTER_API_KEY: "k" })).toBeNull();
  });
  it("reads OpenAI alone with a default output limit", () => {
    expect(readScanConfigValues({ OPENAI_API_KEY: " k ", CONSTRULINK_AI_MODEL: " m " })).toEqual({
      openai: { apiKey: "k", model: "m" },
      openrouter: undefined,
      transcribeModel: "gpt-4o-mini-transcribe",
      maxOutputTokens: 1024,
    });
  });
  it("reads OpenRouter alone", () => {
    const config = readScanConfigValues({ OPENROUTER_API_KEY: "k2", CONSTRULINK_OPENROUTER_MODEL: "vendor/model" });
    expect(config?.openai).toBeUndefined();
    expect(config?.openrouter).toEqual({ apiKey: "k2", model: "vendor/model" });
  });
  it("reads both, OpenAI first by convention of the caller", () => {
    const config = readScanConfigValues({
      OPENAI_API_KEY: "k", CONSTRULINK_AI_MODEL: "m", OPENROUTER_API_KEY: "k2", CONSTRULINK_OPENROUTER_MODEL: "v/m",
    });
    expect(config?.openai?.model).toBe("m");
    expect(config?.openrouter?.model).toBe("v/m");
  });
  it("uses CONSTRULINK_TRANSCRIBE_MODEL when set", () => {
    const base = { OPENAI_API_KEY: "k", CONSTRULINK_AI_MODEL: "m" };
    expect(readScanConfigValues({ ...base, CONSTRULINK_TRANSCRIBE_MODEL: " whisper-1 " })?.transcribeModel).toBe("whisper-1");
  });
  it("accepts a bounded output limit and ignores invalid ones", () => {
    const base = { OPENAI_API_KEY: "k", CONSTRULINK_AI_MODEL: "m" };
    expect(readScanConfigValues({ ...base, CONSTRULINK_AI_MAX_OUTPUT_TOKENS: "2000" })?.maxOutputTokens).toBe(2000);
    expect(readScanConfigValues({ ...base, CONSTRULINK_AI_MAX_OUTPUT_TOKENS: "99999" })?.maxOutputTokens).toBe(1024);
    expect(readScanConfigValues({ ...base, CONSTRULINK_AI_MAX_OUTPUT_TOKENS: "abc" })?.maxOutputTokens).toBe(1024);
  });
});
