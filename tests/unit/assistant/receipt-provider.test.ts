import { describe, expect, it, vi } from "vitest";
import { AssistantProviderError, createOpenAiProvider, createOpenRouterProvider } from "@/modules/assistant/provider-transport";

const config = { apiKey: "sk-test", model: "gpt-test", maxOutputTokens: 512 };
const envelope = (text: string) => ({ model: "gpt-test", output: [{ type: "message", content: [{ type: "output_text", text }] }] });
const respond = (body: unknown, status = 200) => vi.fn(async () => new Response(JSON.stringify(body), { status }));

describe("createOpenAiProvider", () => {
  it("sends a strict json_schema request with the image and returns the output text", async () => {
    const fetcher = respond(envelope("{}"));
    const provider = createOpenAiProvider(config, fetcher as unknown as typeof fetch);
    const result = await provider.generateMultimodal({ imageBase64: "AAAA", mimeType: "image/png" });
    expect(result).toEqual({ outputText: "{}", model: "gpt-test" });
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.openai.com/v1/responses");
    const body = JSON.parse(String(init.body));
    expect(body.store).toBe(false);
    expect(body.max_output_tokens).toBe(512);
    expect(body.text.format.strict).toBe(true);
    expect(body.input[0].content[1]).toEqual({ type: "input_image", image_url: "data:image/png;base64,AAAA" });
  });
  it("sends PDFs as input_file", async () => {
    const fetcher = respond(envelope("{}"));
    await createOpenAiProvider(config, fetcher as unknown as typeof fetch).generateMultimodal({ imageBase64: "AAAA", mimeType: "application/pdf" });
    const body = JSON.parse(String((fetcher.mock.calls[0] as unknown as [string, RequestInit])[1].body));
    expect(body.input[0].content[1].type).toBe("input_file");
  });
  it("rejects unsupported mime types before any request", async () => {
    const fetcher = respond(envelope("{}"));
    await expect(createOpenAiProvider(config, fetcher as unknown as typeof fetch).generateMultimodal({ imageBase64: "AAAA", mimeType: "text/html" })).rejects.toBeInstanceOf(AssistantProviderError);
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("throws on HTTP errors and malformed envelopes", async () => {
    await expect(createOpenAiProvider(config, respond({}, 500) as unknown as typeof fetch).generateMultimodal({ imageBase64: "A", mimeType: "image/png" })).rejects.toBeInstanceOf(AssistantProviderError);
    await expect(createOpenAiProvider(config, respond({ nope: 1 }) as unknown as typeof fetch).generateMultimodal({ imageBase64: "A", mimeType: "image/png" })).rejects.toBeInstanceOf(AssistantProviderError);
  });
});

describe("createOpenRouterProvider", () => {
  const orEnvelope = (content: string | null) => ({ model: "or/model", choices: [{ message: { content } }] });
  const call = (fetcher: ReturnType<typeof respond>, mimeType = "image/png") =>
    createOpenRouterProvider(config, fetcher as unknown as typeof fetch).generateMultimodal({ imageBase64: "AAAA", mimeType });

  it("posts chat-completions with strict json_schema and the image, and returns the message content", async () => {
    const fetcher = respond(orEnvelope("{}"));
    expect(await call(fetcher)).toEqual({ outputText: "{}", model: "or/model" });
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://openrouter.ai/api/v1/chat/completions");
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer sk-test");
    const body = JSON.parse(String(init.body));
    expect(body.model).toBe("gpt-test");
    expect(body.max_tokens).toBe(512);
    expect(body.response_format.json_schema.strict).toBe(true);
    expect(body.messages[1].content[1]).toEqual({ type: "image_url", image_url: { url: "data:image/png;base64,AAAA" } });
  });
  it("sends PDFs as a file part", async () => {
    const fetcher = respond(orEnvelope("{}"));
    await call(fetcher, "application/pdf");
    const body = JSON.parse(String((fetcher.mock.calls[0] as unknown as [string, RequestInit])[1].body));
    expect(body.messages[1].content[1].type).toBe("file");
  });
  it("treats null content as empty text, rejects bad mime, HTTP errors and malformed bodies", async () => {
    expect((await call(respond(orEnvelope(null)))).outputText).toBe("");
    await expect(call(respond(orEnvelope("{}")), "text/html")).rejects.toBeInstanceOf(AssistantProviderError);
    await expect(call(respond({}, 429))).rejects.toBeInstanceOf(AssistantProviderError);
    await expect(call(respond({ choices: [] }))).rejects.toBeInstanceOf(AssistantProviderError);
  });
});

describe("generateStructured", () => {
  const args = { instructions: "regras", text: "olá", schemaName: "x", schema: { type: "object" } };

  it("OpenAI: sends instructions, text and a strict schema", async () => {
    const fetcher = respond(envelope("{}"));
    const out = await createOpenAiProvider(config, fetcher as unknown as typeof fetch).generateStructured(args);
    expect(out.outputText).toBe("{}");
    const body = JSON.parse(String((fetcher.mock.calls[0] as unknown as [string, RequestInit])[1].body));
    expect(body.instructions).toBe("regras");
    expect(body.input[0].content[0]).toEqual({ type: "input_text", text: "olá" });
    expect(body.text.format).toMatchObject({ name: "x", strict: true });
  });
  it("OpenRouter: sends system + user messages and a strict schema", async () => {
    const fetcher = respond({ model: "or/m", choices: [{ message: { content: "{}" } }] });
    const out = await createOpenRouterProvider(config, fetcher as unknown as typeof fetch).generateStructured(args);
    expect(out.outputText).toBe("{}");
    const body = JSON.parse(String((fetcher.mock.calls[0] as unknown as [string, RequestInit])[1].body));
    expect(body.messages).toEqual([{ role: "system", content: "regras" }, { role: "user", content: "olá" }]);
    expect(body.response_format.json_schema).toMatchObject({ name: "x", strict: true });
  });
  it("both throw AssistantProviderError on HTTP failure", async () => {
    await expect(createOpenAiProvider(config, respond({}, 500) as unknown as typeof fetch).generateStructured(args)).rejects.toBeInstanceOf(AssistantProviderError);
    await expect(createOpenRouterProvider(config, respond({}, 500) as unknown as typeof fetch).generateStructured(args)).rejects.toBeInstanceOf(AssistantProviderError);
  });
});
