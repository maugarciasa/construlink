import { describe, expect, it } from "vitest";
import { budgetItemInputSchema, categoryInputSchema, expenseInputSchema, paymentInputSchema, reversePaymentSchema } from "@/modules/expenses/schema";
import { MAX_AMOUNT_CENTS } from "@/modules/shared/money-limits";
import { workInputSchema } from "@/modules/works/work-schema";

const uuid = "11111111-1111-4111-8111-111111111111";
const valid = { workId: uuid, categoryId: uuid, occurredOn: "2026-10-07", amountCents: 1500, description: "Cimento" };

describe("expenseInputSchema", () => {
  it("accepts a minimal valid expense", () => {
    expect(expenseInputSchema.safeParse(valid).success).toBe(true);
  });
  it.each([0, -1, 1.5, Number.NaN, MAX_AMOUNT_CENTS + 1])("rejects amount %s", (amountCents) => {
    expect(expenseInputSchema.safeParse({ ...valid, amountCents }).success).toBe(false);
  });
  it.each(["2026-02-30", "07/10/2026", "", "2026-13-01"])("rejects date %s", (occurredOn) => {
    expect(expenseInputSchema.safeParse({ ...valid, occurredOn }).success).toBe(false);
  });
  it("rejects whitespace-only description and trims valid ones", () => {
    expect(expenseInputSchema.safeParse({ ...valid, description: "   " }).success).toBe(false);
    expect(expenseInputSchema.parse({ ...valid, description: "  Areia  " }).description).toBe("Areia");
  });
  it("rejects over-long fields", () => {
    expect(expenseInputSchema.safeParse({ ...valid, description: "a".repeat(201) }).success).toBe(false);
    expect(expenseInputSchema.safeParse({ ...valid, counterparty: "a".repeat(151) }).success).toBe(false);
    expect(expenseInputSchema.safeParse({ ...valid, notes: "a".repeat(501) }).success).toBe(false);
  });
  it("turns empty optional text into undefined", () => {
    const parsed = expenseInputSchema.parse({ ...valid, counterparty: "  ", notes: "" });
    expect(parsed.counterparty).toBeUndefined();
    expect(parsed.notes).toBeUndefined();
  });
  it("defaults to paid, single installment", () => {
    const parsed = expenseInputSchema.parse(valid);
    expect(parsed.paid).toBe(true);
    expect(parsed.installments).toBe(1);
    expect(parsed.dueOn).toBeUndefined();
  });
  it("requires dueOn when not paid", () => {
    expect(expenseInputSchema.safeParse({ ...valid, paid: false }).success).toBe(false);
    expect(expenseInputSchema.safeParse({ ...valid, paid: false, dueOn: "2026-11-01" }).success).toBe(true);
    expect(expenseInputSchema.safeParse({ ...valid, paid: false, dueOn: "2026-02-30" }).success).toBe(false);
  });
  it("accepts a partial expense without due date", () => {
    expect(expenseInputSchema.safeParse({ ...valid, paid: false, partial: true }).success).toBe(true);
    expect(expenseInputSchema.parse({ ...valid, paid: false, partial: true }).partial).toBe(true);
  });
  it("rejects a partial expense in installments", () => {
    expect(expenseInputSchema.safeParse({ ...valid, paid: false, partial: true, installments: 3, dueOn: "2026-11-01" }).success).toBe(false);
  });
  it("rejects unpaid without partial and without due date even when partial is false", () => {
    expect(expenseInputSchema.safeParse({ ...valid, paid: false, partial: false }).success).toBe(false);
  });
  it.each([0, 25, 1.5, -1])("rejects installments %s", (installments) => {
    expect(expenseInputSchema.safeParse({ ...valid, installments }).success).toBe(false);
  });
  it.each([1, 2, 24])("accepts installments %s", (installments) => {
    expect(expenseInputSchema.safeParse({ ...valid, installments }).success).toBe(true);
  });
  it("rejects non-uuid ids", () => {
    expect(expenseInputSchema.safeParse({ ...valid, workId: "x" }).success).toBe(false);
  });
});

const payment = { workId: uuid, expenseId: uuid, requestKey: "22222222-2222-4222-8222-222222222222", amountCents: 3_000_000, paidOn: "2026-10-10" };

describe("paymentInputSchema", () => {
  it("accepts a minimal payment", () => {
    expect(paymentInputSchema.safeParse(payment).success).toBe(true);
  });
  it.each([0, -5, 1.5, Number.NaN, MAX_AMOUNT_CENTS + 1])("rejects amount %s", (amountCents) => {
    expect(paymentInputSchema.safeParse({ ...payment, amountCents }).success).toBe(false);
  });
  it("rejects a method outside the list", () => {
    expect(paymentInputSchema.safeParse({ ...payment, method: "bitcoin" }).success).toBe(false);
    expect(paymentInputSchema.safeParse({ ...payment, method: "pix" }).success).toBe(true);
  });
  it("rejects a request key that is not a UUID", () => {
    expect(paymentInputSchema.safeParse({ ...payment, requestKey: "abc" }).success).toBe(false);
  });
  it("rejects a bad date", () => {
    expect(paymentInputSchema.safeParse({ ...payment, paidOn: "10/10/2026" }).success).toBe(false);
  });
});

describe("reversePaymentSchema", () => {
  it("requires work and payment ids", () => {
    expect(reversePaymentSchema.safeParse({ workId: uuid, paymentId: uuid }).success).toBe(true);
    expect(reversePaymentSchema.safeParse({ workId: uuid, paymentId: "x" }).success).toBe(false);
  });
});

describe("categoryInputSchema / budgetItemInputSchema / workInputSchema", () => {
  it("validates category kind and name", () => {
    expect(categoryInputSchema.safeParse({ workId: uuid, name: "Pintura", kind: "other" }).success).toBe(true);
    expect(categoryInputSchema.safeParse({ workId: uuid, name: "Pintura", kind: "x" }).success).toBe(false);
    expect(categoryInputSchema.safeParse({ workId: uuid, name: " ", kind: "other" }).success).toBe(false);
  });
  it("allows planned 0 but not negative", () => {
    expect(budgetItemInputSchema.safeParse({ workId: uuid, categoryId: uuid, plannedCents: 0 }).success).toBe(true);
    expect(budgetItemInputSchema.safeParse({ workId: uuid, categoryId: uuid, plannedCents: -1 }).success).toBe(false);
  });
  it("requires a work name", () => {
    expect(workInputSchema.safeParse({ name: " " }).success).toBe(false);
    expect(workInputSchema.parse({ name: " Casa " }).name).toBe("Casa");
  });
});
