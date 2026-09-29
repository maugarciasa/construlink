import { describe, expect, it, vi } from "vitest";
import { createOpenAiAssistantProvider, AssistantProviderError } from "../../../src/modules/assistant/provider-transport";

const config = { apiKey: "unit-test-sentinel-not-a-credential", model: "test-model", maxOutputTokens: 300 };

function response(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), { status, headers: { "content-type": "application/json" } });
}

const validEnvelope = {
  id: "resp_test",
  model: "test-model-2026-09-01",
  usage: { input_tokens: 500, output_tokens: 80, total_tokens: 580 },
  output: [{
    type: "message",
    role: "assistant",
    content: [{
      type: "output_text",
      text: JSON.stringify({
        summary: "Rascunho para revisão.",
        assumptions: ["Quantidades não foram informadas."],
        suggestions: [{ name: "Alvenaria", category: "material", stage: "Vedação", unit: "m2", rationale: "Confirmar com o projeto." }],
      }),
    }],
  }],
};

describe("OpenAI Responses transport", () => {
  it("sends only minimized user text with storage disabled and a strict schema", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(response(validEnvelope));
    const provider = createOpenAiAssistantProvider(config, fetcher);

    const result = await provider.generate({ description: "Planejar itens de alvenaria para a etapa de vedação." });

    expect(result).toMatchObject({ provider: "openai", model: "test-model-2026-09-01", inputTokens: 500, outputTokens: 80 });
    const [url, init] = fetcher.mock.calls[0];
    expect(url).toBe("https://api.openai.com/v1/responses");
    expect(init?.redirect).toBe("error");
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    expect(body.store).toBe(false);
    expect(body.max_output_tokens).toBe(300);
    expect(JSON.stringify(body)).toContain("Planejar itens de alvenaria");
    expect(JSON.stringify(body)).not.toContain("workId");
    expect(JSON.stringify(body)).not.toContain("consent");
    expect(JSON.stringify(body)).not.toContain("categoryId");
    expect(body.text).toMatchObject({ format: { type: "json_schema", strict: true } });
  });

  it("does not reveal provider response details on a rejected request", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response("secret provider diagnostic", { status: 429 }));
    const provider = createOpenAiAssistantProvider(config, fetcher);

    let failure: unknown;
    try {
      await provider.generate({ description: "Planejar itens de alvenaria para a etapa de vedação." });
    } catch (error) {
      failure = error;
    }
    expect(failure).toBeInstanceOf(AssistantProviderError);
    expect(String(failure)).not.toContain("secret provider diagnostic");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});
