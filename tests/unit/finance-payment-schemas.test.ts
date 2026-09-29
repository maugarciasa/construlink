import { describe, expect, it } from "vitest";
import { financialAccountSchema, financialCommandResultSchema, financialCommandSchema } from "../../src/modules/finance/schemas";

const ids = {
  account: "35000000-0000-4000-8000-000000000001",
  counterparty: "35000000-0000-4000-8000-000000000002",
  installment: "35000000-0000-4000-8000-000000000003",
  credit: "35000000-0000-4000-8000-000000000004",
  loan: "35000000-0000-4000-8000-000000000005",
};

describe("payment and cash command contracts", () => {
  it("accepts exact cent strings and rejects numeric money or unknown payload fields", () => {
    expect(financialCommandSchema.parse({
      version: 1,
      type: "pay",
      sourceKind: "cash",
      occurredOn: "2026-09-28",
      accountId: ids.account,
      counterpartyId: ids.counterparty,
      amount: "200000",
      allocations: [{ installmentId: ids.installment, amount: "200000" }],
    })).toMatchObject({ type: "pay", amount: "200000" });

    expect(financialCommandSchema.safeParse({
      version: 1, type: "pay", sourceKind: "cash", occurredOn: "2026-09-28", accountId: ids.account,
      counterpartyId: ids.counterparty, amount: 200000,
      allocations: [{ installmentId: ids.installment, amount: "200000" }],
    }).success).toBe(false);
    expect(financialCommandSchema.safeParse({
      version: 1, type: "pay", sourceKind: "cash", occurredOn: "2026-09-28", accountId: ids.account,
      counterpartyId: ids.counterparty, amount: "200000", allocations: [], admin: true,
    }).success).toBe(false);
  });

  it("validates each T08 command as a strict discriminated contract", () => {
    const commands = [
      { version: 1, type: "advance", occurredOn: "2026-09-28", accountId: ids.account, counterpartyId: ids.counterparty, amount: "5000", reason: "Adiantamento de material" },
      { version: 1, type: "apply_credit", occurredOn: "2026-09-28", creditEffectId: ids.credit, allocations: [{ installmentId: ids.installment, amount: "5000" }] },
      { version: 1, type: "transfer", occurredOn: "2026-09-28", fromAccountId: ids.account, toAccountId: "35000000-0000-4000-8000-000000000006", amount: "1000" },
      { version: 1, type: "fund", occurredOn: "2026-09-28", accountId: ids.account, amount: "100000", sourceName: "Recursos próprios", sourceType: "own" },
    ];
    for (const command of commands) expect(financialCommandSchema.safeParse(command).success, command.type).toBe(true);
    expect(financialCommandSchema.safeParse({ ...commands[0], amount: "0" }).success).toBe(false);
    expect(financialCommandSchema.safeParse({ ...commands[0], amount: "-1" }).success).toBe(false);
  });

  it("keeps every payment result amount serialized as canonical cents text", () => {
    const valid = {
      type: "pay", eventId: ids.credit, paymentId: ids.loan,
      allocatedAmountCents: "200000", cashAmountCents: "200000",
    };
    expect(financialCommandResultSchema.parse(valid)).toEqual(valid);
    expect(financialCommandResultSchema.safeParse({ ...valid, cashAmountCents: 200000 }).success).toBe(false);
    expect(financialCommandResultSchema.safeParse({ ...valid, cashAmountCents: "0" }).success).toBe(true);
  });

  it("accepts a direct-bank payment without an owner cash account", () => {
    const command = {
      version: 1, type: "pay", sourceKind: "bank_direct", occurredOn: "2026-09-28",
      counterpartyId: ids.counterparty, loanId: ids.loan, amount: "200000",
      allocations: [{ installmentId: ids.installment, amount: "200000" }],
    };
    expect(financialCommandSchema.parse(command)).toEqual(command);
    expect(financialCommandSchema.safeParse({ ...command, accountId: ids.account }).success).toBe(false);
    expect(financialCommandSchema.safeParse({ ...command, sourceKind: "cash", accountId: undefined }).success).toBe(false);
  });

  it("accepts expense, loan draw and split principal/fee repayment contracts", () => {
    const bankDirectExpense = {
      version: 1, type: "record_expense", occurredOn: "2026-09-28", counterpartyId: ids.counterparty,
      description: "Compra paga pelo banco", totalAmountCents: "100000",
      items: [{ scopeItemId: ids.installment, quantity: "2", unitPrice: "500", recognizedQuantity: "2" }],
      installments: [{ dueOn: "2026-09-28", amount: "100000" }],
      payment: {
        sourceKind: "bank_direct", loanId: ids.loan, amount: "100000",
        allocations: [{ installmentNumber: 1, amount: "100000" }],
      },
    };
    expect(financialCommandSchema.safeParse(bankDirectExpense).success).toBe(true);
    expect(financialCommandSchema.safeParse({
      ...bankDirectExpense,
      payment: { ...bankDirectExpense.payment, loanId: undefined },
    }).success).toBe(false);

    const commands = [
      {
        version: 1, type: "record_expense", occurredOn: "2026-09-28", counterpartyId: ids.counterparty,
        description: "Compra de material", totalAmountCents: "100000",
        items: [{ scopeItemId: ids.installment, quantity: "2", unitPrice: "500", recognizedQuantity: "2" }],
        installments: [{ dueOn: "2026-09-28", amount: "100000" }],
        payment: { sourceKind: "cash", accountId: ids.account, amount: "100000", allocations: [{ installmentNumber: 1, amount: "100000" }] },
      },
      {
        version: 1, type: "draw_loan", occurredOn: "2026-09-28", amount: "500000",
        loan: { mode: "create", counterpartyId: ids.counterparty, name: "Crédito obra", contractedPrincipalCents: "1000000" },
        destination: { kind: "account", accountId: ids.account },
      },
      {
        version: 1, type: "draw_loan", occurredOn: "2026-09-28", amount: "200000",
        loan: { mode: "existing", loanId: ids.loan },
        destination: { kind: "supplier_payment", counterpartyId: ids.counterparty, allocations: [{ installmentId: ids.installment, amount: "200000" }] },
      },
      {
        version: 1, type: "repay_loan", occurredOn: "2026-09-28", loanId: ids.loan,
        accountId: ids.account, principalCents: "90000", feeCents: "10000", feeScopeItemId: ids.installment,
      },
    ];
    for (const command of commands) expect(financialCommandSchema.safeParse(command).success, command.type).toBe(true);
    expect(financialCommandSchema.safeParse({ ...commands[0], totalAmountCents: "99999" }).success).toBe(false);
    expect(financialCommandSchema.safeParse({ ...commands[2], feeScopeItemId: undefined }).success).toBe(false);
    expect(financialCommandSchema.safeParse({
      version: 1, type: "record_expense", occurredOn: "2026-09-28", counterpartyId: ids.counterparty,
      description: "Compra de material", totalAmountCents: "100000",
      items: [{ scopeItemId: ids.installment, quantity: "2", unitPrice: "500", recognizedQuantity: "3" }],
      installments: [{ dueOn: "2026-09-28", amount: "100000" }],
    }).success).toBe(false);
  });
});

describe("financial account form contract", () => {
  it("accepts a valid account name and supported account kind", () => {
    expect(financialAccountSchema.parse({
      name: "Conta da obra", accountType: "checking", institution: "Banco local", identifierSuffix: "1234",
    })).toEqual({ name: "Conta da obra", accountType: "checking", institution: "Banco local", identifierSuffix: "1234" });
    expect(financialAccountSchema.safeParse({
      name: " ", accountType: "crypto", institution: "", identifierSuffix: "123456789",
    }).success).toBe(false);
  });
});

