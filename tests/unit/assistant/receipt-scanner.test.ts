import { describe, expect, it, vi } from "vitest";
import {
  matchScopeItem,
  scanReceiptImage,
  ReceiptScanError,
  type ScopeItemCandidate,
  type ScanReceiptImageInput,
} from "@/modules/assistant/receipt-scanner";
import type {
  AssistantProvider,
  AssistantProviderResult,
} from "@/modules/assistant/provider-transport";

describe("matchScopeItem", () => {
  const scopeCimentoId = "11111111-1111-4111-8111-111111111111";
  const scopeCimentoCPIIId = "22222222-2222-4222-8222-222222222222";
  const scopeAreiaId = "33333333-3333-4333-8333-333333333333";
  const scopeTubo25Id = "44444444-4444-4444-8444-444444444444";
  const scopeTubo50Id = "55555555-5555-4555-8555-555555555555";

  const candidates: ScopeItemCandidate[] = [
    { id: scopeCimentoId, name: "Cimento", unit: "sc" },
    { id: scopeCimentoCPIIId, name: "Cimento CP-II", unit: "sc" },
    { id: scopeAreiaId, name: "Areia Média Lavada", unit: "m3" },
    { id: scopeTubo25Id, name: "Tubo PVC Soldável 25mm", unit: "m" },
    { id: scopeTubo50Id, name: "Tubo PVC Soldável 50mm", unit: "m" },
  ];

  it("retorna o id em match exato", () => {
    const result = matchScopeItem("Cimento", candidates);
    expect(result).toBe(scopeCimentoId);
  });

  it("ignora diferenças de maiúsculas/minúsculas e acentuação", () => {
    const result = matchScopeItem("areia media lavada", candidates);
    expect(result).toBe(scopeAreiaId);
  });

  it("encontra correspondência quando a descrição contém o escopo como substring ou tokens", () => {
    const result = matchScopeItem("Saco de Cimento CP-II 50kg Votoran", candidates);
    expect(result).toBe(scopeCimentoCPIIId);
  });

  it("prioriza o candidato mais específico entre opções genéricas e detalhadas", () => {
    // Ambos "Cimento" e "Cimento CP-II" existem como candidatos.
    // "Saco de Cimento CP-II 50kg" deve casar com "Cimento CP-II", não o genérico "Cimento".
    const result = matchScopeItem("Saco de Cimento CP-II 50kg", candidates);
    expect(result).toBe(scopeCimentoCPIIId);
  });

  it("ignora pontuações e caracteres especiais", () => {
    const result = matchScopeItem("Cimento CP-II - 50 kg (Votoran)!", candidates);
    expect(result).toBe(scopeCimentoCPIIId);
  });

  it("diferencia especificações com números ou medidas conflitantes", () => {
    const result = matchScopeItem("Tubo PVC Soldável 25mm Barra 3m Tigre", candidates);
    expect(result).toBe(scopeTubo25Id);

    const result50 = matchScopeItem("Tubo PVC Soldável 50mm 6 metros", candidates);
    expect(result50).toBe(scopeTubo50Id);
  });

  it("retorna undefined quando não há correlação razoável", () => {
    const result = matchScopeItem("Almoço marmitex da equipe", candidates);
    expect(result).toBeUndefined();
  });

  it("retorna undefined se a lista de candidatos for vazia", () => {
    const result = matchScopeItem("Cimento CP-II", []);
    expect(result).toBeUndefined();
  });

  it("retorna undefined se a descrição for vazia ou apenas espaços", () => {
    const result = matchScopeItem("   ", candidates);
    expect(result).toBeUndefined();
  });

  it("não casa palavras com significados opostos ou qualificadores diferentes", () => {
    const fineGrainCandidates: ScopeItemCandidate[] = [
      { id: "99999999-9999-4999-8999-999999999999", name: "Areia Grossa", unit: "m3" },
    ];
    // "Areia Fina" não deve casar com "Areia Grossa"
    const result = matchScopeItem("Areia Fina", fineGrainCandidates);
    expect(result).toBeUndefined();
  });
});

describe("scanReceiptImage", () => {
  const scopeCimentoId = "11111111-1111-4111-8111-111111111111";
  const scopeAreiaId = "22222222-2222-4222-8222-222222222222";

  const candidates: ScopeItemCandidate[] = [
    { id: scopeCimentoId, name: "Cimento CP-II", unit: "sc" },
    { id: scopeAreiaId, name: "Areia Média Lavada", unit: "m3" },
  ];

  const validExtractionJson = JSON.stringify({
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
        description: "Almoço da equipe marmitex",
        quantity: 2,
        unit: "un",
        unitPriceCents: 2475,
        totalCents: 4950,
      },
    ],
    notes: "Cupom fiscal 004821",
  });

  function createMockProvider(outputText: string): AssistantProvider {
    return {
      generate: vi.fn(),
      generateMultimodal: vi.fn().mockResolvedValue({
        outputText,
        provider: "openai",
        model: "gpt-4o-mini",
        inputTokens: 1000,
        outputTokens: 200,
      } satisfies AssistantProviderResult),
    };
  }

  it("chama provider.generateMultimodal com os parâmetros corretos", async () => {
    const provider = createMockProvider(validExtractionJson);
    const input: ScanReceiptImageInput = {
      provider,
      imageBase64: "base64-encoded-image-data",
      mimeType: "image/jpeg",
      scopeItems: candidates,
    };

    await scanReceiptImage(input);

    expect(provider.generateMultimodal).toHaveBeenCalledTimes(1);
    expect(provider.generateMultimodal).toHaveBeenCalledWith({
      imageBase64: "base64-encoded-image-data",
      mimeType: "image/jpeg",
    });
  });

  it("enriquece os itens extraídos com suggestedScopeItemId correspondente", async () => {
    const provider = createMockProvider(validExtractionJson);
    const result = await scanReceiptImage({
      provider,
      imageBase64: "dummy-base64",
      mimeType: "image/png",
      scopeItems: candidates,
    });

    expect(result.counterpartyName).toBe("Depósito de Materiais Silva");
    expect(result.totalCents).toBe(15450);
    expect(result.items).toHaveLength(2);

    // Primeiro item casou com Cimento CP-II
    expect(result.items[0].description).toBe("Saco de cimento CP-II 50kg");
    expect(result.items[0].suggestedScopeItemId).toBe(scopeCimentoId);

    // Segundo item sem correlação não recebe suggestedScopeItemId
    expect(result.items[1].description).toBe("Almoço da equipe marmitex");
    expect(result.items[1].suggestedScopeItemId).toBeUndefined();
  });

  it("preserva suggestedScopeItemId pré-existente caso já venha definido", async () => {
    const preAssignedId = "33333333-3333-4333-8333-333333333333";
    const jsonWithPreAssigned = JSON.stringify({
      counterpartyName: "Depósito Silva",
      counterpartyDocument: null,
      issueDate: null,
      totalCents: 10500,
      items: [
        {
          description: "Saco de cimento CP-II 50kg",
          quantity: 3,
          unit: "sc",
          unitPriceCents: 3500,
          totalCents: 10500,
          suggestedScopeItemId: preAssignedId,
        },
      ],
      notes: "",
    });

    const provider = createMockProvider(jsonWithPreAssigned);
    const result = await scanReceiptImage({
      provider,
      imageBase64: "dummy-base64",
      mimeType: "image/png",
      scopeItems: candidates,
    });

    expect(result.items[0].suggestedScopeItemId).toBe(preAssignedId);
  });

  it("retorna resultado sem matching caso scopeItems não sejam fornecidos", async () => {
    const provider = createMockProvider(validExtractionJson);
    const result = await scanReceiptImage({
      provider,
      imageBase64: "dummy-base64",
      mimeType: "image/png",
    });

    expect(result.items[0].suggestedScopeItemId).toBeUndefined();
    expect(result.items[1].suggestedScopeItemId).toBeUndefined();
  });

  it("lida corretamente com markdown code blocks em torno do JSON", async () => {
    const markdownWrapped = `\`\`\`json\n${validExtractionJson}\n\`\`\``;
    const provider = createMockProvider(markdownWrapped);

    const result = await scanReceiptImage({
      provider,
      imageBase64: "dummy-base64",
      mimeType: "image/png",
    });

    expect(result.counterpartyName).toBe("Depósito de Materiais Silva");
    expect(result.items).toHaveLength(2);
  });

  it("rejeita com ReceiptScanError amigável se a saída não for JSON válido", async () => {
    const provider = createMockProvider("I am not a valid JSON output");

    await expect(
      scanReceiptImage({
        provider,
        imageBase64: "dummy-base64",
        mimeType: "image/png",
      }),
    ).rejects.toThrow(ReceiptScanError);

    await expect(
      scanReceiptImage({
        provider,
        imageBase64: "dummy-base64",
        mimeType: "image/png",
      }),
    ).rejects.toThrow(/JSON/i);
  });

  it("rejeita com ReceiptScanError amigável se a saída violar o schema Zod", async () => {
    // Falta campo obrigatório 'items' e totalCents é negativo
    const invalidSchemaJson = JSON.stringify({
      counterpartyName: "Loja Teste",
      totalCents: -500,
    });
    const provider = createMockProvider(invalidSchemaJson);

    await expect(
      scanReceiptImage({
        provider,
        imageBase64: "dummy-base64",
        mimeType: "image/png",
      }),
    ).rejects.toThrow(ReceiptScanError);
  });

  it("propaga erros lançados pelo próprio provider", async () => {
    const failingProvider: AssistantProvider = {
      generate: vi.fn(),
      generateMultimodal: vi.fn().mockRejectedValue(new Error("Network connection error")),
    };

    await expect(
      scanReceiptImage({
        provider: failingProvider,
        imageBase64: "dummy-base64",
        mimeType: "image/png",
      }),
    ).rejects.toThrow("Network connection error");
  });
});
