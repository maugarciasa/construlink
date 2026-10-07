import { describe, expect, it, vi } from "vitest";
import {
  createOpenAiAssistantProvider,
  AssistantProviderError,
} from "@/modules/assistant/provider-transport";
import { receiptExtractionJsonSchema } from "@/modules/assistant/schemas";

const config = {
  apiKey: "unit-test-sentinel-not-a-credential",
  model: "gpt-4o-mini",
  maxOutputTokens: 1500,
};

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const sampleExtraction = {
  counterpartyName: "Depósito de Materiais Silva",
  counterpartyDocument: "12.345.678/0001-90",
  issueDate: "2026-09-29",
  totalCents: 15450,
  items: [
    {
      description: "Saco de cimento CP-II 50kg",
      quantity: 3,
      unit: "sc",
      unitPriceCents: 3500,
      totalCents: 10500,
    },
    {
      description: "Areia média lavada m3",
      quantity: 1,
      unit: "m3",
      unitPriceCents: 4950,
      totalCents: 4950,
    },
  ],
  notes: "Cupom fiscal 004821",
};

const validEnvelope = {
  id: "resp_receipt_test",
  model: "gpt-4o-mini",
  usage: { input_tokens: 1200, output_tokens: 250, total_tokens: 1450 },
  output: [
    {
      type: "message",
      role: "assistant",
      content: [
        {
          type: "output_text",
          text: JSON.stringify(sampleExtraction),
        },
      ],
    },
  ],
};

describe("Multimodal vision receipt transport in AssistantProvider", () => {
  it("counts the same fixed multimodal input that it later generates from", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse({ object: "response.input_tokens", input_tokens: 1200 }))
      .mockResolvedValueOnce(jsonResponse(validEnvelope));
    const provider = createOpenAiAssistantProvider(config, fetcher);
    const input = {
      description: "Extraia os dados deste comprovante.",
      imageBase64: "ZmFrZS1pbWFnZS1ieXRlcw==",
      mimeType: "image/jpeg",
    };
    const countTokens = (provider as unknown as {
      countMultimodalInputTokens(value: typeof input): Promise<number>;
    }).countMultimodalInputTokens;

    expect(await countTokens.call(provider, input)).toBe(1200);
    await provider.generateMultimodal(input);

    expect(fetcher).toHaveBeenCalledTimes(2);
    const [countUrl, countInit] = fetcher.mock.calls[0];
    const [generateUrl, generateInit] = fetcher.mock.calls[1];
    expect(countUrl).toBe("https://api.openai.com/v1/responses/input_tokens");
    expect(generateUrl).toBe("https://api.openai.com/v1/responses");
    const countBody = JSON.parse(String(countInit?.body)) as Record<string, unknown>;
    const generateBody = JSON.parse(String(generateInit?.body)) as Record<string, unknown>;
    expect(countBody).toMatchObject({
      model: "gpt-4o-mini",
      instructions: generateBody.instructions,
      input: generateBody.input,
      text: generateBody.text,
    });
    expect(generateBody.store).toBe(false);
    expect(generateBody.max_output_tokens).toBe(1500);
  });

  it("uses input_file with base64 PDF data for token counting and generation", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse({ object: "response.input_tokens", input_tokens: 1800 }))
      .mockResolvedValueOnce(jsonResponse(validEnvelope));
    const provider = createOpenAiAssistantProvider(config, fetcher);
    const input = {
      description: "Extraia os dados deste comprovante.",
      imageBase64: "JVBERi0xLjQ=",
      mimeType: "application/pdf",
    };
    const countTokens = (provider as unknown as {
      countMultimodalInputTokens(value: typeof input): Promise<number>;
    }).countMultimodalInputTokens;

    expect(await countTokens.call(provider, input)).toBe(1800);
    await provider.generateMultimodal(input);

    for (const [, init] of fetcher.mock.calls) {
      const body = JSON.parse(String(init?.body)) as {
        input: Array<{ content: Array<{ type: string; filename?: string; file_data?: string }> }>;
      };
      expect(body.input[0].content).toContainEqual({
        type: "input_file",
        filename: "comprovante.pdf",
        file_data: "data:application/pdf;base64,JVBERi0xLjQ=",
      });
      expect(body.input[0].content.some((item) => item.type === "input_image")).toBe(false);
    }
  });

  it("rejects an invalid token count response", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({ object: "response.input_tokens", input_tokens: "many" }));
    const provider = createOpenAiAssistantProvider(config, fetcher);
    const countTokens = (provider as unknown as {
      countMultimodalInputTokens(value: { imageBase64: string; mimeType: string }): Promise<number>;
    }).countMultimodalInputTokens;

    await expect(countTokens.call(provider, { imageBase64: "ZmFrZQ==", mimeType: "image/jpeg" }))
      .rejects.toThrow(AssistantProviderError);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("sends multimodal request with input_image data URI, store: false, and receiptExtractionJsonSchema", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse(validEnvelope));
    const provider = createOpenAiAssistantProvider(config, fetcher);

    const result = await provider.generateMultimodal({
      description: "Nota fiscal de compra de cimento e areia.",
      imageBase64: "ZmFrZS1pbWFnZS1ieXRlcw==",
      mimeType: "image/jpeg",
    });

    expect(result).toMatchObject({
      provider: "openai",
      model: "gpt-4o-mini",
      inputTokens: 1200,
      outputTokens: 250,
    });
    expect(result.outputText).toBe(JSON.stringify(sampleExtraction));

    expect(fetcher).toHaveBeenCalledTimes(1);
    const [url, init] = fetcher.mock.calls[0];
    expect(url).toBe("https://api.openai.com/v1/responses");
    expect(init?.method).toBe("POST");
    expect(init?.redirect).toBe("error");

    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    expect(body.store).toBe(false);
    expect(body.model).toBe("gpt-4o-mini");
    expect(body.max_output_tokens).toBe(1500);

    // Verify structured output format
    expect(body.text).toEqual({
      format: {
        type: "json_schema",
        name: "receipt_extraction",
        strict: true,
        schema: receiptExtractionJsonSchema,
      },
    });

    // Verify user message payload
    const input = body.input as Array<{ role: string; content: Array<{ type: string; [key: string]: unknown }> }>;
    expect(Array.isArray(input)).toBe(true);
    expect(input[0].role).toBe("user");

    const imageContent = input[0].content.find((c) => c.type === "input_image");
    expect(imageContent).toBeDefined();
    expect(imageContent?.image_url).toBe("data:image/jpeg;base64,ZmFrZS1pbWFnZS1ieXRlcw==");

    const textContent = input[0].content.find((c) => c.type === "input_text");
    expect(textContent).toBeDefined();
    expect(textContent?.text).toContain("Nota fiscal de compra de cimento e areia.");
  });

  it("handles imageBase64 already formatted as data URI without duplicating prefix", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse(validEnvelope));
    const provider = createOpenAiAssistantProvider(config, fetcher);

    await provider.generateMultimodal({
      imageBase64: "data:image/png;base64,YWJjMTIz",
      mimeType: "image/png",
    });

    const [, init] = fetcher.mock.calls[0];
    const body = JSON.parse(String(init?.body)) as { input: Array<{ content: Array<{ type: string; image_url?: string }> }> };
    const imageContent = body.input[0].content.find((c) => c.type === "input_image");
    expect(imageContent?.image_url).toBe("data:image/png;base64,YWJjMTIz");
  });

  it("works when description is omitted", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse(validEnvelope));
    const provider = createOpenAiAssistantProvider(config, fetcher);

    const result = await provider.generateMultimodal({
      imageBase64: "ZmFrZS1pbWFnZQ==",
      mimeType: "image/webp",
    });

    expect(result.outputText).toBe(JSON.stringify(sampleExtraction));
    const [, init] = fetcher.mock.calls[0];
    const body = JSON.parse(String(init?.body)) as { input: Array<{ content: Array<{ type: string; image_url?: string }> }> };
    const imageContent = body.input[0].content.find((c) => c.type === "input_image");
    expect(imageContent?.image_url).toBe("data:image/webp;base64,ZmFrZS1pbWFnZQ==");
  });

  it("throws AssistantProviderError when network fetch fails or times out", async () => {
    const fetcher = vi.fn<typeof fetch>().mockRejectedValue(new Error("Network timeout"));
    const provider = createOpenAiAssistantProvider(config, fetcher);

    await expect(
      provider.generateMultimodal({
        imageBase64: "ZmFrZQ==",
        mimeType: "image/jpeg",
      }),
    ).rejects.toThrow(AssistantProviderError);
  });

  it("throws AssistantProviderError on non-200 HTTP responses without leaking raw details", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response("rate limited", { status: 429 }));
    const provider = createOpenAiAssistantProvider(config, fetcher);

    let caughtError: unknown;
    try {
      await provider.generateMultimodal({
        imageBase64: "ZmFrZQ==",
        mimeType: "image/jpeg",
      });
    } catch (err) {
      caughtError = err;
    }

    expect(caughtError).toBeInstanceOf(AssistantProviderError);
    expect(String(caughtError)).not.toContain("rate limited");
  });

  it("throws AssistantProviderError when OpenAI response envelope is invalid", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({ invalid: "envelope" }));
    const provider = createOpenAiAssistantProvider(config, fetcher);

    await expect(
      provider.generateMultimodal({
        imageBase64: "ZmFrZQ==",
        mimeType: "image/jpeg",
      }),
    ).rejects.toThrow(AssistantProviderError);
  });

  it("falls back to deterministic token estimation if token count endpoint returns 404", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response("Not Found", { status: 404 }));
    const provider = createOpenAiAssistantProvider(config, fetcher);
    const tokens = await provider.countMultimodalInputTokens({
      description: "Extraia os dados deste comprovante.",
      imageBase64: "ZmFrZQ==",
      mimeType: "image/jpeg",
    });
    expect(tokens).toBeGreaterThanOrEqual(100);
    expect(tokens).toBeLessThanOrEqual(5000);
  });
});
