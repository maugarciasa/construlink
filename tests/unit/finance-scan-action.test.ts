import { beforeEach, describe, expect, it, vi } from "vitest";
import { scanReceiptAction } from "@/modules/finance/actions";
import * as logModule from "@/lib/log";
import type { ConfiguredAssistantRuntime } from "@/modules/assistant/config-values";
import * as receiptWorkflowModule from "@/modules/assistant/receipt-workflow";
import * as adminClientModule from "@/modules/assistant/admin-client";
import { parseReceiptExtraction } from "@/modules/assistant/receipt-scanner";

// Mock server-only modules
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

let mockUser: { id: string } | null = { id: "user-123" };
let mockWorkResult: { data: { id: string } | null; error: Error | null } = {
  data: { id: "10000000-0000-4000-8000-000000000001" },
  error: null,
};
let mockScopeItemsResult: {
  data: Array<{ id: string; name: string; unit: string | null }> | null;
  error: Error | null;
} = {
  data: [
    { id: "20000000-0000-4000-8000-000000000001", name: "Cimento CP-II", unit: "sc" },
    { id: "20000000-0000-4000-8000-000000000002", name: "Tijolo 8 furos", unit: "milheiro" },
  ],
  error: null,
};

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: vi.fn(async () => ({
    auth: {
      getUser: vi.fn(async () => ({
        data: { user: mockUser },
        error: mockUser ? null : new Error("No session"),
      })),
    },
    from: vi.fn((table: string) => {
      if (table === "works") {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              maybeSingle: vi.fn(async () => mockWorkResult),
            })),
          })),
        };
      }
      if (table === "scope_items") {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              is: vi.fn(async () => mockScopeItemsResult),
            })),
          })),
        };
      }
      return {};
    }),
  })),
}));

let mockAssistantConfig: ConfiguredAssistantRuntime | null = {
  apiKey: "mock-key",
  model: "gpt-4o",
  monthlyBudgetMicrosUsd: BigInt(10_000_000),
  inputRateMicrosUsdPerMillion: BigInt(150_000),
  outputRateMicrosUsdPerMillion: BigInt(600_000),
  maxInputTokens: 2000,
  maxOutputTokens: 1000,
};
let mockWorkflowFailure: Error | null = null;

vi.mock("@/modules/assistant/config", () => ({
  readAssistantConfig: vi.fn(() => mockAssistantConfig),
}));

const mockProviderOutput = JSON.stringify({
  counterpartyName: "Depósito de Materiais Silva",
  counterpartyDocument: "12.345.678/0001-90",
  issueDate: "2026-09-29",
  totalCents: 7000,
  items: [
    {
      description: "Saco de Cimento CP-II 50kg",
      quantity: 2,
      unit: "sc",
      unitPriceCents: 3500,
      totalCents: 7000,
    },
  ],
  notes: "NFC-e 12345",
});

let mockProviderFailure: Error | null = null;

vi.mock("@/modules/assistant/provider", () => ({
  createOpenAiAssistantProvider: vi.fn(() => ({
    generate: vi.fn(),
    countMultimodalInputTokens: vi.fn(async () => 100),
    generateMultimodal: vi.fn(async () => {
      if (mockProviderFailure) throw mockProviderFailure;
      return {
        outputText: mockProviderOutput,
        provider: "openai" as const,
        model: "gpt-4o",
        inputTokens: 100,
        outputTokens: 50,
      };
    }),
  })),
}));

vi.mock("@/modules/assistant/admin-client", () => ({
  createAssistantAdminClient: vi.fn(() => ({})),
}));

vi.mock("@/modules/assistant/receipt-workflow", () => ({
  createReceiptExtraction: vi.fn(async (_client: unknown, input: { scopeItems?: Array<{ id: string; name: string; unit?: string }> }) => {
    if (mockWorkflowFailure) throw mockWorkflowFailure;
    return parseReceiptExtraction(mockProviderOutput, input.scopeItems);
  }),
}));

describe("scanReceiptAction", () => {
  const validWorkId = "10000000-0000-4000-8000-000000000001";

  beforeEach(() => {
    vi.clearAllMocks();
    mockUser = { id: "user-123" };
    mockWorkResult = {
      data: { id: validWorkId },
      error: null,
    };
    mockScopeItemsResult = {
      data: [
        { id: "20000000-0000-4000-8000-000000000001", name: "Cimento CP-II", unit: "sc" },
        { id: "20000000-0000-4000-8000-000000000002", name: "Tijolo 8 furos", unit: "milheiro" },
      ],
      error: null,
    };
    mockAssistantConfig = {
      apiKey: "mock-key",
      model: "gpt-4o",
      monthlyBudgetMicrosUsd: BigInt(10_000_000),
      inputRateMicrosUsdPerMillion: BigInt(150_000),
      outputRateMicrosUsdPerMillion: BigInt(600_000),
      maxInputTokens: 2000,
      maxOutputTokens: 1000,
    };
    mockProviderFailure = null;
    mockWorkflowFailure = null;
  });

  function createValidFormData(field = "file") {
    const formData = new FormData();
    formData.set("workId", validWorkId);
    const file = new File(["fake-image-content"], "cupom.jpg", { type: "image/jpeg" });
    formData.set(field, file);
    return formData;
  }

  it("rejeita requisição quando usuário não está autenticado", async () => {
    const logSpy = vi.spyOn(logModule, "logActionError");
    mockUser = null;

    const formData = createValidFormData();
    const result = await scanReceiptAction(formData);

    expect(result).toEqual({
      ok: false,
      error: "Entre novamente para escanear comprovantes.",
    });
    expect(logSpy).not.toHaveBeenCalled();
  });

  it("rejeita requisição com workId inválido", async () => {
    const logSpy = vi.spyOn(logModule, "logActionError");

    const formData = createValidFormData();
    formData.set("workId", "invalid-uuid");

    const result = await scanReceiptAction(formData);

    expect(result).toEqual({
      ok: false,
      error: "Obra não encontrada ou acesso não autorizado.",
    });
    expect(logSpy).not.toHaveBeenCalled();
  });

  it("rejeita requisição quando obra não existe ou usuário não tem acesso", async () => {
    const logSpy = vi.spyOn(logModule, "logActionError");
    mockWorkResult = { data: null, error: null };

    const formData = createValidFormData();
    const result = await scanReceiptAction(formData);

    expect(result).toEqual({
      ok: false,
      error: "Obra não encontrada ou acesso não autorizado.",
    });
    expect(logSpy).not.toHaveBeenCalled();
  });

  it("rejeita requisição quando nenhum arquivo é fornecido", async () => {
    const logSpy = vi.spyOn(logModule, "logActionError");

    const formData = new FormData();
    formData.set("workId", validWorkId);

    const result = await scanReceiptAction(formData);

    expect(result).toEqual({
      ok: false,
      error: "Escolha o arquivo do comprovante.",
    });
    expect(logSpy).not.toHaveBeenCalled();
  });

  it("rejeita arquivo com 0 bytes", async () => {
    const logSpy = vi.spyOn(logModule, "logActionError");

    const formData = new FormData();
    formData.set("workId", validWorkId);
    const emptyFile = new File([], "vazio.jpg", { type: "image/jpeg" });
    formData.set("file", emptyFile);

    const result = await scanReceiptAction(formData);

    expect(result).toEqual({
      ok: false,
      error: "O arquivo deve ter entre 1 byte e 15 MiB.",
    });
    expect(logSpy).not.toHaveBeenCalled();
  });

  it("rejeita arquivo maior que 15 MiB", async () => {
    const logSpy = vi.spyOn(logModule, "logActionError");

    const formData = new FormData();
    formData.set("workId", validWorkId);
    const hugeFile = new File(["chunk"], "grande.jpg", { type: "image/jpeg" });
    Object.defineProperty(hugeFile, "size", { value: 15 * 1024 * 1024 + 1 });
    formData.set("file", hugeFile);

    const result = await scanReceiptAction(formData);

    expect(result).toEqual({
      ok: false,
      error: "O arquivo deve ter entre 1 byte e 15 MiB.",
    });
    expect(logSpy).not.toHaveBeenCalled();
  });

  it("rejeita tipo MIME não suportado", async () => {
    const logSpy = vi.spyOn(logModule, "logActionError");

    const formData = new FormData();
    formData.set("workId", validWorkId);
    const textFile = new File(["test text"], "comprovante.txt", { type: "text/plain" });
    formData.set("file", textFile);

    const result = await scanReceiptAction(formData);

    expect(result).toEqual({
      ok: false,
      error: "Formato de arquivo não suportado. Envie PDF, JPEG, PNG ou WebP.",
    });
    expect(logSpy).not.toHaveBeenCalled();
  });

  it("retorna erro quando assistente não está configurado", async () => {
    const logSpy = vi.spyOn(logModule, "logActionError");
    mockAssistantConfig = null;

    const formData = createValidFormData();
    const result = await scanReceiptAction(formData);

    expect(result).toEqual({
      ok: false,
      error: "Assistente de visão offline. Configure o provedor de IA e o orçamento.",
    });
    expect(logSpy).not.toHaveBeenCalled();
    expect(receiptWorkflowModule.createReceiptExtraction).not.toHaveBeenCalled();
  });

  it("envia o comprovante validado ao workflow de orçamento com o cliente administrativo", async () => {
    const formData = createValidFormData("file");

    const result = await scanReceiptAction(formData);

    expect(result.ok).toBe(true);
    expect(adminClientModule.createAssistantAdminClient).toHaveBeenCalledTimes(1);
    expect(receiptWorkflowModule.createReceiptExtraction).toHaveBeenCalledTimes(1);
    const [, workflowInput] = vi.mocked(receiptWorkflowModule.createReceiptExtraction).mock.calls[0];
    expect(workflowInput).toMatchObject({
      workId: validWorkId,
      mimeType: "image/jpeg",
      scopeItems: [
        { id: "20000000-0000-4000-8000-000000000001", name: "Cimento CP-II", unit: "sc" },
        { id: "20000000-0000-4000-8000-000000000002", name: "Tijolo 8 furos", unit: "milheiro" },
      ],
    });
    expect(typeof (workflowInput as { imageBase64: unknown }).imageBase64).toBe("string");
  });

  it("extrai comprovante com sucesso usando campo 'file' e casa itens com escopo da obra", async () => {
    const formData = createValidFormData("file");

    const result = await scanReceiptAction(formData);

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("Expected ok: true");

    expect(result.data.counterpartyName).toBe("Depósito de Materiais Silva");
    expect(result.data.counterpartyDocument).toBe("12.345.678/0001-90");
    expect(result.data.totalCents).toBe(7000);
    expect(result.data.items).toHaveLength(1);
    expect(result.data.items[0]).toMatchObject({
      description: "Saco de Cimento CP-II 50kg",
      quantity: 2,
      unit: "sc",
      unitPriceCents: 3500,
      totalCents: 7000,
      suggestedScopeItemId: "20000000-0000-4000-8000-000000000001",
    });
  });

  it("extrai comprovante com sucesso usando campo 'receiptFile' e documento PDF", async () => {
    const formData = new FormData();
    formData.set("workId", validWorkId);
    const pdfFile = new File(["%PDF-1.4 test"], "nota.pdf", { type: "application/pdf" });
    formData.set("receiptFile", pdfFile);

    const result = await scanReceiptAction(formData);

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("Expected ok: true");
    expect(result.data.totalCents).toBe(7000);
  });

  it("captura erros da extração e retorna { ok: false, error } registrando no log", async () => {
    const logSpy = vi.spyOn(logModule, "logActionError").mockImplementation(() => {});
    mockWorkflowFailure = new Error("API OpenAI temporariamente indisponível");

    const formData = createValidFormData();
    const result = await scanReceiptAction(formData);

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("Expected ok: false");
    expect(result.error).toContain("API OpenAI temporariamente indisponível");
    expect(logSpy).toHaveBeenCalledWith("scanReceiptAction", mockWorkflowFailure);
  });

  it("trata falha inesperada no banco de dados registrando no log", async () => {
    const logSpy = vi.spyOn(logModule, "logActionError").mockImplementation(() => {});
    const dbError = new Error("DB connection timeout");
    mockScopeItemsResult = { data: null, error: dbError };

    const formData = createValidFormData();
    const result = await scanReceiptAction(formData);

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("Expected ok: false");
    expect(result.error).toBe("DB connection timeout");
    expect(logSpy).toHaveBeenCalledWith("scanReceiptAction", dbError);
  });
});
