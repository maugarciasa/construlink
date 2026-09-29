import { describe, expect, it, vi } from "vitest";
import { logActionError } from "@/lib/log";

describe("logActionError", () => {
  it("formats single-line JSON log with action, name, message and code without leaking extra fields", () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const errorWithSecrets = {
      name: "PostgrestError",
      message: "Database operation failed",
      code: "23505",
      details: "Key (name)=(Conta Secreta) already exists",
      hint: "Check constraints",
      secretToken: "super-secret-token",
      amountCents: 500000,
      payload: { supplier: "Fornecedor Confidencial" },
    };

    logActionError("createFinancialAccountAction", errorWithSecrets);

    expect(consoleSpy).toHaveBeenCalledTimes(1);
    const loggedRaw = consoleSpy.mock.calls[0][0];

    // Verify it is a valid single-line string
    expect(typeof loggedRaw).toBe("string");
    expect(loggedRaw).not.toContain("\n");

    const parsed = JSON.parse(loggedRaw);
    expect(parsed).toEqual({
      action: "createFinancialAccountAction",
      name: "PostgrestError",
      message: "Database operation failed",
      code: "23505",
    });

    // Ensure forbidden fields NEVER leak into the log
    expect(parsed.details).toBeUndefined();
    expect(parsed.hint).toBeUndefined();
    expect(parsed.secretToken).toBeUndefined();
    expect(parsed.amountCents).toBeUndefined();
    expect(parsed.payload).toBeUndefined();

    consoleSpy.mockRestore();
  });

  it("handles standard Error instances without a code", () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const standardError = new TypeError("Failed to execute fetch");
    logActionError("testAction", standardError);

    expect(consoleSpy).toHaveBeenCalledTimes(1);
    const parsed = JSON.parse(consoleSpy.mock.calls[0][0]);
    expect(parsed).toEqual({
      action: "testAction",
      name: "TypeError",
      message: "Failed to execute fetch",
    });
    expect(parsed.code).toBeUndefined();

    consoleSpy.mockRestore();
  });
});
