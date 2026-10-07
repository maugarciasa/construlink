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
});
