import { describe, expect, it, vi } from "vitest";
import { AssistantProviderError, createOpenAiProvider } from "@/modules/assistant/provider-transport";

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
