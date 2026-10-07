import { describe, expect, it, vi } from "vitest";
import { normalizeAudioMimeType, transcribeAudio } from "@/modules/assistant/audio";
import { AssistantProviderError, type AssistantProvider } from "@/modules/assistant/provider-transport";
import { extractExpenseFromText, matchCategoryId, parseVoiceExpense, VoiceExtractionError } from "@/modules/assistant/voice-workflow";

describe("normalizeAudioMimeType", () => {
  it("strips codec params and maps aliases", () => {
    expect(normalizeAudioMimeType("voz", "audio/webm;codecs=opus")).toBe("audio/webm");
    expect(normalizeAudioMimeType("voz", "audio/x-m4a")).toBe("audio/mp4");
    expect(normalizeAudioMimeType("voz", "video/mp4")).toBe("audio/mp4");
    expect(normalizeAudioMimeType("voz", "audio/x-wav")).toBe("audio/wav");
  });
  it("falls back to the extension and passes unknown types through", () => {
    expect(normalizeAudioMimeType("nota.mp3", "")).toBe("audio/mpeg");
    expect(normalizeAudioMimeType("x.exe", "application/octet-stream")).toBe("application/octet-stream");
  });
});

describe("transcribeAudio", () => {
  const config = { apiKey: "sk-test", model: "stt-model" };
  const input = { bytes: new Uint8Array([1, 2, 3]), mimeType: "audio/webm" };
  const respond = (body: unknown, status = 200) => vi.fn(async () => new Response(JSON.stringify(body), { status }));

  it("posts multipart with model, language and file, and returns the trimmed text", async () => {
    const fetcher = respond({ text: "  comprei cimento  " });
    expect(await transcribeAudio(config, input, fetcher as unknown as typeof fetch)).toBe("comprei cimento");
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.openai.com/v1/audio/transcriptions");
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer sk-test");
    const form = init.body as FormData;
    expect(form.get("model")).toBe("stt-model");
    expect(form.get("language")).toBe("pt");
    expect((form.get("file") as File).name).toBe("voz.webm");
  });
  it("rejects unsupported types before any request", async () => {
    const fetcher = respond({ text: "x" });
    await expect(transcribeAudio(config, { ...input, mimeType: "text/html" }, fetcher as unknown as typeof fetch)).rejects.toBeInstanceOf(AssistantProviderError);
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("rejects HTTP errors, empty and malformed answers", async () => {
    await expect(transcribeAudio(config, input, respond({}, 500) as unknown as typeof fetch)).rejects.toBeInstanceOf(AssistantProviderError);
    await expect(transcribeAudio(config, input, respond({ text: "   " }) as unknown as typeof fetch)).rejects.toBeInstanceOf(AssistantProviderError);
    await expect(transcribeAudio(config, input, respond({ nope: 1 }) as unknown as typeof fetch)).rejects.toBeInstanceOf(AssistantProviderError);
  });
});

const GOOD = JSON.stringify({ amountCents: 15000, description: " 3 sacos de cimento ", counterpartyName: "Depósito Central", categoryName: "Materiais", occurredOn: "2026-10-06" });

describe("parseVoiceExpense", () => {
  it("parses and trims", () => {
    expect(parseVoiceExpense(GOOD)).toEqual({ amountCents: 15000, description: "3 sacos de cimento", counterpartyName: "Depósito Central", categoryName: "Materiais", occurredOn: "2026-10-06" });
  });
  it("turns bad amounts and impossible dates into null instead of failing", () => {
    const out = parseVoiceExpense(JSON.stringify({ amountCents: -5, description: null, counterpartyName: "  ", categoryName: null, occurredOn: "2026-02-30" }));
    expect(out.amountCents).toBeNull();
    expect(out.occurredOn).toBeNull();
    expect(out.counterpartyName).toBeNull();
  });
  it("rejects non-json and wrong shapes", () => {
    expect(() => parseVoiceExpense("lixo")).toThrow(VoiceExtractionError);
    expect(() => parseVoiceExpense("{}")).toThrow(VoiceExtractionError);
  });
});

describe("matchCategoryId", () => {
  const categories = [{ id: "a", name: "Mão de obra" }, { id: "b", name: "Materiais" }];
  it("matches ignoring case and accents, never guesses", () => {
    expect(matchCategoryId(categories, "mao de OBRA")).toBe("a");
    expect(matchCategoryId(categories, "Material")).toBeNull();
    expect(matchCategoryId(categories, null)).toBeNull();
  });
});

describe("extractExpenseFromText", () => {
  const input = { transcript: "comprei cimento", today: "2026-10-07", categories: ["Materiais"] };
  const textProvider = (outputText: string): AssistantProvider => ({
    generateMultimodal: async () => { throw new Error("n/a"); },
    generateStructured: async () => ({ outputText, model: "m" }),
  });
  const down: AssistantProvider = {
    generateMultimodal: async () => { throw new Error("n/a"); },
    generateStructured: async () => { throw new Error("down"); },
  };

  it("sends today, categories and the transcript as data", async () => {
    const spy = vi.fn(async () => ({ outputText: GOOD, model: "m" }));
    await extractExpenseFromText([{ generateMultimodal: async () => { throw new Error("n/a"); }, generateStructured: spy }], input);
    const call = (spy.mock.calls[0] as unknown as [{ text: string; schemaName: string }])[0];
    expect(call.schemaName).toBe("voice_expense");
    expect(call.text).toContain("2026-10-07");
    expect(call.text).toContain('["Materiais"]');
    expect(call.text).toContain('"comprei cimento"');
  });
  it("falls back when the first errors or answers garbage", async () => {
    expect((await extractExpenseFromText([down, textProvider(GOOD)], input)).amountCents).toBe(15000);
    expect((await extractExpenseFromText([textProvider("lixo"), textProvider(GOOD)], input)).amountCents).toBe(15000);
  });
  it("fails when all providers fail or none exist", async () => {
    await expect(extractExpenseFromText([down, textProvider("{}")], input)).rejects.toBeInstanceOf(VoiceExtractionError);
    await expect(extractExpenseFromText([], input)).rejects.toBeInstanceOf(VoiceExtractionError);
  });
});
