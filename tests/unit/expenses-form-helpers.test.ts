import { describe, expect, it } from "vitest";
import { installmentSummary, laborTotalCents, retryExpenseId } from "@/modules/expenses/form-helpers";
import { MAX_RECEIPT_BYTES } from "@/modules/expenses/receipt-limits";
import { receiptFilesError } from "@/modules/expenses/receipts";

const nbsp = (text: string | null) => text?.replace(/ /g, " ");

describe("installmentSummary", () => {
  it("shows an even split as count × value", () => {
    expect(nbsp(installmentSummary("1.200,00", 3))).toBe("3 × R$ 400,00");
  });
  it("shows the remainder cents on the first installments", () => {
    expect(nbsp(installmentSummary("10,00", 3))).toBe("1 × R$ 3,34 + 2 × R$ 3,33");
  });
  it("handles a single installment", () => {
    expect(nbsp(installmentSummary("50", 1))).toBe("1 × R$ 50,00");
  });
  it("returns null for invalid amount or count", () => {
    expect(installmentSummary("", 3)).toBeNull();
    expect(installmentSummary("abc", 3)).toBeNull();
    expect(installmentSummary("0,00", 3)).toBeNull();
    expect(installmentSummary("0,02", 3)).toBeNull();
    expect(installmentSummary("10,00", 0)).toBeNull();
  });
});

describe("laborTotalCents", () => {
  it("multiplies days by the daily rate in cents", () => {
    expect(laborTotalCents("5", "250,00")).toBe(125000);
  });
  it("rejects empty, fractional or non-positive inputs", () => {
    expect(laborTotalCents("", "250,00")).toBeNull();
    expect(laborTotalCents("2.5", "250,00")).toBeNull();
    expect(laborTotalCents("0", "250,00")).toBeNull();
    expect(laborTotalCents("3", "")).toBeNull();
  });
});

describe("receiptFilesError", () => {
  it("accepts up to 5 files of up to 15 MiB", () => {
    expect(receiptFilesError([1, 2, 3, 4, MAX_RECEIPT_BYTES])).toBeNull();
  });
  it("rejects a sixth file, counting the ones already attached", () => {
    expect(receiptFilesError([1, 1, 1, 1, 1, 1])).toMatch(/no máximo 5 fotos/);
    expect(receiptFilesError([1, 1], 4)).toMatch(/no máximo 5 fotos/);
  });
  it("rejects a file over 15 MiB", () => {
    expect(receiptFilesError([MAX_RECEIPT_BYTES + 1])).toMatch(/15 MiB/);
  });
});

describe("retryExpenseId", () => {
  const ID = "3f1c2b8e-6a4d-4c3b-9e2f-1a2b3c4d5e6f";

  it("keeps editing the saved expense through later errors, with or without an id", () => {
    let id = retryExpenseId(undefined, { error: "Despesa salva, mas a foto não subiu", id: ID });
    expect(id).toBe(ID);
    id = retryExpenseId(id, { error: "Esta compra parcelada já foi salva.", id: ID });
    expect(id).toBe(ID);
    expect(retryExpenseId(id, { error: "Envie no máximo 5 fotos por despesa." })).toBe(ID);
  });

  it("starts a new expense after 'Salvar e lançar outra' or a queued draft", () => {
    expect(retryExpenseId(ID, { success: "Despesa salva.", again: true, id: ID })).toBeUndefined();
    expect(retryExpenseId(ID, { queued: true })).toBeUndefined();
  });

  it("stays in create mode while nothing was saved", () => {
    expect(retryExpenseId(undefined, { error: "Informe a descrição" })).toBeUndefined();
  });
});
