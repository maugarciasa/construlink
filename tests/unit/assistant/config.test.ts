import { describe, expect, it } from "vitest";
import { readScanConfigValues } from "@/modules/assistant/config-values";

describe("readScanConfigValues", () => {
  it("is offline without key or model", () => {
    expect(readScanConfigValues({})).toBeNull();
    expect(readScanConfigValues({ OPENAI_API_KEY: "k" })).toBeNull();
    expect(readScanConfigValues({ CONSTRULINK_AI_MODEL: "m" })).toBeNull();
  });
  it("reads key and model with a default output limit", () => {
    expect(readScanConfigValues({ OPENAI_API_KEY: " k ", CONSTRULINK_AI_MODEL: " m " })).toEqual({ apiKey: "k", model: "m", maxOutputTokens: 1024 });
  });
  it("accepts a bounded output limit and ignores invalid ones", () => {
    const base = { OPENAI_API_KEY: "k", CONSTRULINK_AI_MODEL: "m" };
    expect(readScanConfigValues({ ...base, CONSTRULINK_AI_MAX_OUTPUT_TOKENS: "2000" })?.maxOutputTokens).toBe(2000);
    expect(readScanConfigValues({ ...base, CONSTRULINK_AI_MAX_OUTPUT_TOKENS: "99999" })?.maxOutputTokens).toBe(1024);
    expect(readScanConfigValues({ ...base, CONSTRULINK_AI_MAX_OUTPUT_TOKENS: "abc" })?.maxOutputTokens).toBe(1024);
  });
});
