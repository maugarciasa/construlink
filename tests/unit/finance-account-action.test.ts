import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFinancialAccountAction } from "@/modules/finance/actions";
import * as logModule from "@/lib/log";

// Mock server-only modules
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

let mockUser: { id: string } | null = { id: "user-123" };
let mockInsertResult: { error: { code: string; message: string } | null } = { error: null };

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: vi.fn(async () => ({
    auth: {
      getUser: vi.fn(async () => ({
        data: { user: mockUser },
        error: mockUser ? null : new Error("No session"),
      })),
    },
    from: vi.fn(() => ({
      insert: vi.fn(async () => mockInsertResult),
    })),
  })),
}));

describe("createFinancialAccountAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUser = { id: "user-123" };
    mockInsertResult = { error: null };
  });

  it("returns validation error message when input data is invalid", async () => {
    const logSpy = vi.spyOn(logModule, "logActionError");

    const formData = new FormData();
    formData.set("workId", "20000000-0000-4000-8000-000000000001");
    formData.set("name", ""); // invalid: empty name
    formData.set("accountType", "invalid_type");

    const result = await createFinancialAccountAction({}, formData);

    expect(result.error).toBe("Informe um nome e tipo de conta válidos.");
    // Expected validation errors must NOT trigger logActionError
    expect(logSpy).not.toHaveBeenCalled();
  });

  it("returns duplicate name message when database returns code 23505", async () => {
    const logSpy = vi.spyOn(logModule, "logActionError");
    mockInsertResult = { error: { code: "23505", message: "duplicate key value violates unique constraint" } };

    const formData = new FormData();
    formData.set("workId", "20000000-0000-4000-8000-000000000001");
    formData.set("name", "Conta Corrente Principal");
    formData.set("accountType", "checking");

    const result = await createFinancialAccountAction({}, formData);

    expect(result.error).toBe("Não foi possível cadastrar a conta. O nome pode já estar em uso.");
    // Expected unique conflict should not be logged as unexpected error
    expect(logSpy).not.toHaveBeenCalled();
  });

  it("logs unexpected database error and returns generic error message", async () => {
    const logSpy = vi.spyOn(logModule, "logActionError").mockImplementation(() => {});
    const unexpectedError = { code: "08006", message: "connection failure" };
    mockInsertResult = { error: unexpectedError };

    const formData = new FormData();
    formData.set("workId", "20000000-0000-4000-8000-000000000001");
    formData.set("name", "Conta Investimento");
    formData.set("accountType", "checking");

    const result = await createFinancialAccountAction({}, formData);

    expect(result.error).toBe("Não foi possível cadastrar a conta. Revise os dados e tente novamente.");
    expect(logSpy).toHaveBeenCalledWith("createFinancialAccountAction", unexpectedError);
  });
});
