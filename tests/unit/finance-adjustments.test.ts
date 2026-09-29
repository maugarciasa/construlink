import { describe, expect, it } from "vitest";
import { financialCommandSchema } from "../../src/modules/finance/schemas";

const ids = {
  operation: "85000000-0000-4000-8000-000000000101",
  item: "85000000-0000-4000-8000-000000000102",
  installment: "c5000000-0000-4000-8000-000000000101",
  payment: "d5000000-0000-4000-8000-000000000101",
  claim: "e5000000-0000-4000-8000-000000000101",
  credit: "e5000000-0000-4000-8000-000000000102",
  account: "65000000-0000-4000-8000-000000000101",
  sourceEvent: "95000000-0000-4000-8000-000000000101",
};

describe("financial adjustment command contracts", () => {
  it("requires exact return allocations across open obligations and paid supplier credit", () => {
    const valid = {
      version: 1,
      type: "return",
      occurredOn: "2026-09-28",
      operationId: ids.operation,
      expectedVersion: 3,
      reason: "Devolução de uma unidade",
      creditStatus: "claimed",
      items: [{
        operationItemId: ids.item,
        quantity: "1",
        amountCents: "10000",
        obligationAdjustments: [{ installmentId: ids.installment, amountCents: "6000" }],
        creditAllocations: [{ paymentId: ids.payment, amountCents: "4000" }],
      }],
    };
    expect(financialCommandSchema.parse(valid)).toMatchObject(valid);
    expect(financialCommandSchema.safeParse({
      ...valid,
      items: [{ ...valid.items[0], creditAllocations: [{ paymentId: ids.payment, amountCents: "4001" }] }],
    }).success).toBe(false);
  });

  it("requires explicit installment allocation when canceling an unexecuted amount", () => {
    const command = {
      version: 1,
      type: "cancel",
      occurredOn: "2026-09-28",
      operationId: ids.operation,
      expectedVersion: 2,
      reason: "Item não será entregue",
      items: [{
        operationItemId: ids.item,
        quantity: "1",
        amountCents: "10000",
        obligationAdjustments: [{ installmentId: ids.installment, amountCents: "10000" }],
      }],
    };
    expect(financialCommandSchema.safeParse(command).success).toBe(true);
    expect(financialCommandSchema.safeParse({
      ...command,
      items: [{ ...command.items[0], obligationAdjustments: [] }],
    }).success).toBe(false);
  });

  it("models claim decisions separately and rejects a non-positive decision", () => {
    const command = {
      version: 1,
      type: "adjust",
      mode: "accept_credit",
      occurredOn: "2026-09-28",
      claimId: ids.claim,
      amountCents: "4000",
      reason: "Fornecedor confirmou o crédito",
    };
    expect(financialCommandSchema.safeParse(command).success).toBe(true);
    expect(financialCommandSchema.safeParse({ ...command, amountCents: "0" }).success).toBe(false);
  });

  it("accepts a discount only when each cent is assigned to an open installment or paid credit", () => {
    const command = {
      version: 1,
      type: "adjust",
      mode: "discount",
      occurredOn: "2026-09-28",
      operationId: ids.operation,
      expectedVersion: 3,
      reason: "Desconto comercial aceito",
      items: [{
        operationItemId: ids.item,
        amountCents: "10000",
        obligationAdjustments: [{ installmentId: ids.installment, amountCents: "6000" }],
        creditAllocations: [{ paymentId: ids.payment, amountCents: "4000" }],
      }],
    };
    expect(financialCommandSchema.safeParse(command).success).toBe(true);
    expect(financialCommandSchema.safeParse({
      ...command,
      items: [{ ...command.items[0], obligationAdjustments: [] }],
    }).success).toBe(false);
  });

  it("allows a refund only as a positive amount against an accepted credit effect", () => {
    const command = {
      version: 1,
      type: "refund",
      occurredOn: "2026-09-28",
      creditEffectId: ids.credit,
      accountId: ids.account,
      amountCents: "4000",
      reason: "Crédito devolvido pelo fornecedor",
    };
    expect(financialCommandSchema.safeParse(command).success).toBe(true);
    expect(financialCommandSchema.safeParse({ ...command, amountCents: "-1" }).success).toBe(false);
  });

  it("accepts a partial reversal with explicit installment allocations", () => {
    const command = {
      version: 1,
      type: "reverse",
      occurredOn: "2026-09-28",
      sourceEventId: ids.sourceEvent,
      paymentId: ids.payment,
      amountCents: "2500",
      allocations: [{ installmentId: ids.installment, amountCents: "2500" }],
      reason: "Pagamento lançado em duplicidade",
    };
    expect(financialCommandSchema.safeParse(command).success).toBe(true);
    expect(financialCommandSchema.safeParse({ ...command, amountCents: "2501" }).success).toBe(false);
  });
});
