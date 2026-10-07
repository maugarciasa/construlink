import { describe, expect, it } from "vitest";
import { expenseFormToInput } from "@/modules/expenses/form-input";

function form(values: Record<string, string>) {
  const f = new FormData();
  for (const [k, v] of Object.entries(values)) f.set(k, v);
  return f;
}

describe("expenseFormToInput", () => {
  it("converts BRL text to cents", () => {
    expect(expenseFormToInput(form({ workId: "w", categoryId: "c", occurredOn: "2026-10-07", amount: "1.234,56", description: "x" })).amountCents).toBe(123456);
  });
  it("yields NaN for unparsable amounts so Zod rejects them", () => {
    expect(expenseFormToInput(form({ amount: "abc" })).amountCents).toBeNaN();
    expect(expenseFormToInput(form({})).amountCents).toBeNaN();
  });
  it("omits id when blank", () => {
    expect(expenseFormToInput(form({ id: "" })).id).toBeUndefined();
  });
  it("defaults to paid with one installment", () => {
    const input = expenseFormToInput(form({}));
    expect(input.paid).toBe(true);
    expect(input.installments).toBe(1);
    expect(input.dueOn).toBeUndefined();
  });
  it("reads paid, dueOn and installments", () => {
    const input = expenseFormToInput(form({ paid: "0", dueOn: "2026-11-05", installments: "3" }));
    expect(input.paid).toBe(false);
    expect(input.dueOn).toBe("2026-11-05");
    expect(input.installments).toBe(3);
    expect(expenseFormToInput(form({ paid: "1" })).paid).toBe(true);
  });
  it("yields NaN installments for garbage so Zod rejects", () => {
    expect(expenseFormToInput(form({ installments: "x" })).installments).toBeNaN();
  });
});
