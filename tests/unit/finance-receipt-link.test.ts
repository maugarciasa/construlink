import { beforeEach, describe, expect, it, vi } from "vitest";
import { recordExpenseAction } from "@/modules/finance/actions";
import { executeFinancialCommand } from "@/modules/finance/commands";
import { linkDocument, reserveDocument, uploadAndConfirmDocument } from "@/modules/documents/workflows";
import { revalidatePath } from "next/cache";

// Mock server-only modules
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

vi.mock("@/modules/finance/commands", () => ({
  executeFinancialCommand: vi.fn(async () => ({
    type: "record_expense" as const,
    eventId: "30000000-0000-4000-8000-000000000001",
    operationId: "40000000-0000-4000-8000-000000000001",
    obligationId: "50000000-0000-4000-8000-000000000001",
    paymentId: null,
    totalAmountCents: "15000",
    recognizedAmountCents: "15000",
    paidAmountCents: "0",
  })),
}));

vi.mock("@/modules/documents/workflows", () => ({
  reserveDocument: vi.fn(async () => ({
    documentId: "70000000-0000-4000-8000-000000000001",
    storagePath: "mock/path/comprovante.jpg",
    workId: "10000000-0000-4000-8000-000000000001",
  })),
  uploadAndConfirmDocument: vi.fn(async () => ({
    ok: true,
    documentId: "70000000-0000-4000-8000-000000000001",
  })),
  linkDocument: vi.fn(async () => "80000000-0000-4000-8000-000000000001"),
}));

let mockUser: { id: string } | null = { id: "user-123" };
const mockCounterpartyId = "20000000-0000-4000-8000-000000000001";

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: vi.fn(async () => ({
    auth: {
      getUser: vi.fn(async () => ({
        data: { user: mockUser },
        error: mockUser ? null : new Error("No session"),
      })),
    },
    from: vi.fn((table: string) => {
      if (table === "counterparties") {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              eq: vi.fn(() => ({
                is: vi.fn(() => ({
                  maybeSingle: vi.fn(async () => ({
                    data: { id: mockCounterpartyId },
                    error: null,
                  })),
                })),
              })),
            })),
          })),
        };
      }
      return {};
    }),
  })),
}));

describe("recordExpenseAction - vínculo e armazenamento de comprovantes", () => {
  const validWorkId = "10000000-0000-4000-8000-000000000001";
  const validScopeItemId = "60000000-0000-4000-8000-000000000001";
  const validIdempotencyKey = "90000000-0000-4000-8000-000000000001";

  beforeEach(() => {
    vi.clearAllMocks();
    mockUser = { id: "user-123" };
  });

  function createValidFormData(): FormData {
    const formData = new FormData();
    formData.set("workId", validWorkId);
    formData.set("scopeItemId", validScopeItemId);
    formData.set("counterpartyId", mockCounterpartyId);
    formData.set("description", "Compra de materiais hidráulicos");
    formData.set("occurredOn", "2026-09-29");
    formData.set("firstDueOn", "2026-09-29");
    formData.set("idempotencyKey", validIdempotencyKey);
    formData.set("installmentCount", "1");
    formData.set("quantity", "1");
    formData.set("unitPrice", "150,00");
    return formData;
  }

  it("preserva comportamento padrão e mensagens quando nenhum comprovante é anexado", async () => {
    const formData = createValidFormData();

    const result = await recordExpenseAction({}, formData);

    expect(executeFinancialCommand).toHaveBeenCalledTimes(1);
    expect(reserveDocument).not.toHaveBeenCalled();
    expect(uploadAndConfirmDocument).not.toHaveBeenCalled();

    expect(revalidatePath).toHaveBeenCalledWith(`/obras/${validWorkId}`);
    expect(revalidatePath).toHaveBeenCalledWith(`/obras/${validWorkId}/financeiro`);
    expect(revalidatePath).not.toHaveBeenCalledWith(`/obras/${validWorkId}/comprovantes`);
    expect(revalidatePath).not.toHaveBeenCalledWith(`/obras/${validWorkId}/documentos`);

    expect(result).toEqual({
      success: "Despesa registrada no histórico financeiro.",
      nextIdempotencyKey: expect.any(String),
    });
  });

  it("ignora receiptFile com 0 bytes mantendo comportamento padrão", async () => {
    const formData = createValidFormData();
    const emptyFile = new File([], "empty.jpg", { type: "image/jpeg" });
    formData.set("receiptFile", emptyFile);

    const result = await recordExpenseAction({}, formData);

    expect(executeFinancialCommand).toHaveBeenCalledTimes(1);
    expect(reserveDocument).not.toHaveBeenCalled();
    expect(uploadAndConfirmDocument).not.toHaveBeenCalled();
    expect(result.success).toBe("Despesa registrada no histórico financeiro.");
  });

  it("rejeita arquivo maior que 15 MiB antes de executar comando financeiro", async () => {
    const formData = createValidFormData();
    const hugeFile = new File(["huge"], "recibo.jpg", { type: "image/jpeg" });
    Object.defineProperty(hugeFile, "size", { value: 15 * 1024 * 1024 + 1 });
    formData.set("receiptFile", hugeFile);

    const result = await recordExpenseAction({}, formData);

    expect(result).toEqual({
      error: "O arquivo deve ter entre 1 byte e 15 MiB.",
    });
    expect(executeFinancialCommand).not.toHaveBeenCalled();
    expect(reserveDocument).not.toHaveBeenCalled();
  });

  it("rejeita formato de arquivo não suportado antes de executar comando financeiro", async () => {
    const formData = createValidFormData();
    const textFile = new File(["test"], "recibo.txt", { type: "text/plain" });
    formData.set("receiptFile", textFile);

    const result = await recordExpenseAction({}, formData);

    expect(result).toEqual({
      error: "Formato de arquivo não suportado. Envie PDF, JPEG, PNG ou WebP.",
    });
    expect(executeFinancialCommand).not.toHaveBeenCalled();
    expect(reserveDocument).not.toHaveBeenCalled();
  });

  it("faz upload e confirmação do comprovante e revalida documentos quando receiptFile é válido", async () => {
    const formData = createValidFormData();
    const receiptFile = new File(["fake-image-bytes"], "cupom-fiscal.jpg", { type: "image/jpeg" });
    formData.set("receiptFile", receiptFile);

    const result = await recordExpenseAction({}, formData);

    expect(executeFinancialCommand).toHaveBeenCalledTimes(1);
    expect(reserveDocument).toHaveBeenCalledWith(
      expect.anything(),
      {
        workId: validWorkId,
        filename: "cupom-fiscal.jpg",
        mimeType: "image/jpeg",
        sizeBytes: receiptFile.size,
      },
    );
    expect(uploadAndConfirmDocument).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        workId: validWorkId,
        documentId: "70000000-0000-4000-8000-000000000001",
        filename: "cupom-fiscal.jpg",
        mimeType: "image/jpeg",
        sizeBytes: receiptFile.size,
      }),
    );
    expect(linkDocument).toHaveBeenCalledWith(
      expect.anything(),
      {
        workId: validWorkId,
        documentId: "70000000-0000-4000-8000-000000000001",
        target: { kind: "finance_event", id: "30000000-0000-4000-8000-000000000001" },
      },
    );

    expect(revalidatePath).toHaveBeenCalledWith(`/obras/${validWorkId}`);
    expect(revalidatePath).toHaveBeenCalledWith(`/obras/${validWorkId}/financeiro`);
    expect(revalidatePath).toHaveBeenCalledWith(`/obras/${validWorkId}/comprovantes`);
    expect(revalidatePath).toHaveBeenCalledWith(`/obras/${validWorkId}/documentos`);

    expect(result).toEqual({
      success: "Despesa registrada e comprovante anexado aos documentos da obra.",
      nextIdempotencyKey: expect.any(String),
    });
  });

  it("suporta envio do comprovante pelo campo alternativo 'file'", async () => {
    const formData = createValidFormData();
    const receiptFile = new File(["%PDF-1.4 sample"], "nota.pdf", { type: "application/pdf" });
    formData.set("file", receiptFile);

    const result = await recordExpenseAction({}, formData);

    expect(executeFinancialCommand).toHaveBeenCalledTimes(1);
    expect(reserveDocument).toHaveBeenCalledWith(
      expect.anything(),
      {
        workId: validWorkId,
        filename: "nota.pdf",
        mimeType: "application/pdf",
        sizeBytes: receiptFile.size,
      },
    );
    expect(uploadAndConfirmDocument).toHaveBeenCalled();
    expect(result.success).toBe("Despesa registrada e comprovante anexado aos documentos da obra.");
  });

  it("preserva o registro financeiro quando uploadAndConfirmDocument falha com erro da aplicação", async () => {
    vi.mocked(uploadAndConfirmDocument).mockResolvedValueOnce({
      ok: false,
      error: "Falha na confirmação do documento",
    });

    const formData = createValidFormData();
    const receiptFile = new File(["bytes"], "cupom.png", { type: "image/png" });
    formData.set("receiptFile", receiptFile);

    const result = await recordExpenseAction({}, formData);

    expect(executeFinancialCommand).toHaveBeenCalledTimes(1);
    expect(reserveDocument).toHaveBeenCalledTimes(1);
    expect(uploadAndConfirmDocument).toHaveBeenCalledTimes(1);

    expect(revalidatePath).toHaveBeenCalledWith(`/obras/${validWorkId}`);
    expect(revalidatePath).toHaveBeenCalledWith(`/obras/${validWorkId}/financeiro`);
    expect(revalidatePath).not.toHaveBeenCalledWith(`/obras/${validWorkId}/comprovantes`);
    expect(revalidatePath).not.toHaveBeenCalledWith(`/obras/${validWorkId}/documentos`);

    expect(result).toEqual({
      success: "Despesa registrada. O comprovante anexado não pôde ser salvo automaticamente.",
      nextIdempotencyKey: expect.any(String),
    });
  });

  it("preserva o registro financeiro quando reserveDocument lança exceção (ex: verificador indisponível)", async () => {
    vi.mocked(reserveDocument).mockRejectedValueOnce(new Error("Document verifier offline"));

    const formData = createValidFormData();
    const receiptFile = new File(["bytes"], "cupom.webp", { type: "image/webp" });
    formData.set("receiptFile", receiptFile);

    const result = await recordExpenseAction({}, formData);

    expect(executeFinancialCommand).toHaveBeenCalledTimes(1);
    expect(reserveDocument).toHaveBeenCalledTimes(1);
    expect(uploadAndConfirmDocument).not.toHaveBeenCalled();

    expect(revalidatePath).toHaveBeenCalledWith(`/obras/${validWorkId}`);
    expect(revalidatePath).toHaveBeenCalledWith(`/obras/${validWorkId}/financeiro`);
    expect(revalidatePath).not.toHaveBeenCalledWith(`/obras/${validWorkId}/comprovantes`);
    expect(revalidatePath).not.toHaveBeenCalledWith(`/obras/${validWorkId}/documentos`);

    expect(result).toEqual({
      success: "Despesa registrada. O comprovante anexado não pôde ser salvo automaticamente.",
      nextIdempotencyKey: expect.any(String),
    });
  });

  it("normaliza arquivo JPEG com MIME image/jpg para image/jpeg ao salvar", async () => {
    const formData = createValidFormData();
    const receiptFile = new File(["bytes"], "foto.jpg", { type: "image/jpg" });
    formData.set("receiptFile", receiptFile);

    const result = await recordExpenseAction({}, formData);

    expect(executeFinancialCommand).toHaveBeenCalledTimes(1);
    expect(reserveDocument).toHaveBeenCalledWith(
      expect.anything(),
      {
        workId: validWorkId,
        filename: "foto.jpg",
        mimeType: "image/jpeg",
        sizeBytes: receiptFile.size,
      },
    );
    expect(result.success).toBe("Despesa registrada e comprovante anexado aos documentos da obra.");
  });
});
