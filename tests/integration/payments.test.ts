import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Scenario } from "../helpers/scenario";
import { createScenario } from "../helpers/scenario";
import { deleteLocalBudgetFixtures } from "../helpers/local-cleanup";

const PROJECT_ID = "construlink-local-20260928-a83d";
type Command = Record<string, unknown>;
type CommandResult = { data: Record<string, unknown> | null; error: { code?: string; message?: string } | null };

async function runCommand(client: SupabaseClient, workId: string, key: string, command: Command): Promise<CommandResult> {
  const rpcClient = client as unknown as { rpc(name: string, args: Record<string, unknown>): Promise<CommandResult> };
  return rpcClient.rpc("execute_financial_command", { p_work_id: workId, p_key: key, p_command: command });
}

function todayInSaoPaulo(): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(new Date());
}

function cleanPaymentFixture(workId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(workId)) throw new Error("Invalid work fixture ID.");
  const root = process.cwd();
  const config = readFileSync(resolve(root, "supabase/config.toml"), "utf8");
  if (!config.includes(`project_id = "${PROJECT_ID}"`)) throw new Error("Refusing cleanup outside Construlink local.");
  const sql = `do $cleanup$
  begin
    alter table public.audit_log disable trigger audit_log_immutable;
    alter table public.command_requests disable trigger command_requests_immutable;
    alter table public.cash_entries disable trigger cash_entries_immutable;
    alter table public.payment_allocations disable trigger payment_allocations_immutable;
    alter table public.supplier_credit_effects disable trigger supplier_credit_effects_immutable;
    alter table public.payments disable trigger payments_immutable;
    alter table public.loan_effects disable trigger loan_effects_immutable;
    alter table public.recognition_effects disable trigger recognition_effects_immutable;
    alter table public.commitment_effects disable trigger commitment_effects_immutable;
    alter table public.installment_adjustments disable trigger installment_adjustments_immutable;
    alter table public.installments disable trigger installments_immutable;
    alter table public.obligations disable trigger obligations_immutable;
    alter table public.operation_items disable trigger operation_items_draft_guard;
    alter table public.operations disable trigger operations_draft_guard;
    alter table public.finance_events disable trigger finance_events_immutable;
    delete from public.audit_log where work_id = '${workId}'::uuid;
    delete from public.command_requests where work_id = '${workId}'::uuid;
    delete from public.payment_allocations where work_id = '${workId}'::uuid;
    delete from public.cash_entries where work_id = '${workId}'::uuid;
    delete from public.supplier_credit_effects where work_id = '${workId}'::uuid;
    delete from public.payments where work_id = '${workId}'::uuid;
    delete from public.loan_effects where work_id = '${workId}'::uuid;
    delete from public.installment_adjustments where work_id = '${workId}'::uuid;
    delete from public.installments where work_id = '${workId}'::uuid;
    delete from public.obligations where work_id = '${workId}'::uuid;
    delete from public.recognition_effects where work_id = '${workId}'::uuid;
    delete from public.commitment_effects where work_id = '${workId}'::uuid;
    delete from public.operation_items where work_id = '${workId}'::uuid;
    delete from public.operations where work_id = '${workId}'::uuid;
    delete from public.loans where work_id = '${workId}'::uuid;
    delete from public.funding_sources where work_id = '${workId}'::uuid;
    delete from public.financial_accounts where work_id = '${workId}'::uuid;
    delete from public.counterparties where work_id = '${workId}'::uuid;
    delete from public.finance_events where work_id = '${workId}'::uuid;
    alter table public.audit_log enable trigger audit_log_immutable;
    alter table public.command_requests enable trigger command_requests_immutable;
    alter table public.cash_entries enable trigger cash_entries_immutable;
    alter table public.payment_allocations enable trigger payment_allocations_immutable;
    alter table public.supplier_credit_effects enable trigger supplier_credit_effects_immutable;
    alter table public.payments enable trigger payments_immutable;
    alter table public.loan_effects enable trigger loan_effects_immutable;
    alter table public.recognition_effects enable trigger recognition_effects_immutable;
    alter table public.commitment_effects enable trigger commitment_effects_immutable;
    alter table public.installment_adjustments enable trigger installment_adjustments_immutable;
    alter table public.installments enable trigger installments_immutable;
    alter table public.obligations enable trigger obligations_immutable;
    alter table public.operation_items enable trigger operation_items_draft_guard;
    alter table public.operations enable trigger operations_draft_guard;
    alter table public.finance_events enable trigger finance_events_immutable;
  end;
  $cleanup$;`;
  const cli = resolve(root, "node_modules/supabase/dist/supabase.js");
  execFileSync(process.execPath, [cli, "db", "query", sql, "--local", "--workdir", root, "--output-format", "json"], {
    cwd: root, encoding: "utf8", windowsHide: true, stdio: ["ignore", "pipe", "pipe"],
  });
}

describe("atomic payments and cash commands", () => {
  let scenario: Scenario;
  let accountId: string;
  let destinationAccountId: string;
  let counterpartyId: string;
  let lenderId: string;
  let scopeItemId: string;
  let financingScopeItemId: string;
  const occurredOn = todayInSaoPaulo();

  beforeEach(async () => {
    scenario = await createScenario();
    const counterparty = await scenario.userA.client.from("counterparties")
      .insert({ work_id: scenario.workA, name: "Fornecedor de teste" }).select("id").single();
    if (counterparty.error) throw counterparty.error;
    counterpartyId = counterparty.data.id;
    const lender = await scenario.userA.client.from("counterparties")
      .insert({ work_id: scenario.workA, name: "Banco de teste" }).select("id").single();
    if (lender.error) throw lender.error;
    lenderId = lender.data.id;

    const accounts = await scenario.userA.client.from("financial_accounts").insert([
      { work_id: scenario.workA, name: "Conta principal", account_type: "checking" },
      { work_id: scenario.workA, name: "Conta reserva", account_type: "savings" },
    ]).select("id,name");
    if (accounts.error) throw accounts.error;
    accountId = accounts.data.find(({ name }) => name === "Conta principal")!.id;
    destinationAccountId = accounts.data.find(({ name }) => name === "Conta reserva")!.id;

    const category = await scenario.userA.client.from("categories")
      .insert({ work_id: scenario.workA, name: "Materiais" }).select("id").single();
    if (category.error) throw category.error;
    const scope = await scenario.userA.client.from("scope_items").insert({
      work_id: scenario.workA, name: "Revestimento", item_type: "material",
      cost_domain: "construction", category_id: category.data.id, unit: "lote",
    }).select("id").single();
    if (scope.error) throw scope.error;
    scopeItemId = scope.data.id;
    const financingScope = await scenario.userA.client.from("scope_items").insert({
      work_id: scenario.workA, name: "Encargos financeiros", item_type: "service",
      cost_domain: "financing", category_id: category.data.id, unit: "serviço",
    }).select("id").single();
    if (financingScope.error) throw financingScope.error;
    financingScopeItemId = financingScope.data.id;
  });

  afterEach(async () => {
    if (!scenario) return;
    cleanPaymentFixture(scenario.workA);
    deleteLocalBudgetFixtures([scenario.workA]);
    await scenario.cleanup();
  });

  it("separates recognized cost, partial payments, advance credit, transfer and funding", async () => {
    const fund = await runCommand(scenario.userA.client, scenario.workA, "a6000000-0000-4000-8000-000000000001", {
      version: 1, type: "fund", occurredOn, accountId, amount: "2000000",
      sourceName: "Recursos próprios", sourceType: "own",
    });
    expect(fund.error).toBeNull();

    const committed = await runCommand(scenario.userA.client, scenario.workA, "a6000000-0000-4000-8000-000000000002", {
      version: 1, type: "confirm_commitment", occurredOn, counterpartyId,
      items: [{ scopeItemId, quantity: "1", unitPrice: "10000.000000" }],
    });
    expect(committed.error).toBeNull();
    const operationId = String(committed.data?.operationId);

    const obligation = await runCommand(scenario.userA.client, scenario.workA, "a6000000-0000-4000-8000-000000000003", {
      version: 1, type: "create_obligation", occurredOn, operationId, expectedVersion: 2, counterpartyId,
      installments: [{ dueOn: occurredOn, amount: "1000000" }],
    });
    expect(obligation.error).toBeNull();

    const recognition = await runCommand(scenario.userA.client, scenario.workA, "a6000000-0000-4000-8000-000000000004", {
      version: 1, type: "recognize", occurredOn, operationId, expectedVersion: 3,
      items: [{ operationItemId: (committed.data?.operationItemIds as string[])[0], quantity: "1" }],
    });
    expect(recognition.data?.recognizedAmountCents).toBe("1000000");
    const installment = await scenario.userA.client.from("installments")
      .select("id").eq("work_id", scenario.workA).single();
    expect(installment.error).toBeNull();

    const payCommand = {
      version: 1, type: "pay", occurredOn, sourceKind: "cash", accountId, counterpartyId, amount: "200000",
      allocations: [{ installmentId: installment.data!.id, amount: "200000" }],
    };
    const first = await runCommand(scenario.userA.client, scenario.workA, "a6000000-0000-4000-8000-000000000005", payCommand);
    expect(first.error).toBeNull();
    const retry = await runCommand(scenario.userA.client, scenario.workA, "a6000000-0000-4000-8000-000000000005", payCommand);
    expect(retry.data?.eventId).toBe(first.data?.eventId);

    const advance = await runCommand(scenario.userA.client, scenario.workA, "a6000000-0000-4000-8000-000000000006", {
      version: 1, type: "advance", occurredOn, accountId, counterpartyId, amount: "50000",
      reason: "Adiantamento de material",
    });
    expect(advance.error).toBeNull();
    expect(advance.data?.creditGrantedCents).toBe("50000");

    const cashBeforeCredit = await scenario.userA.client.from("cash_entries")
      .select("amount_cents").eq("work_id", scenario.workA);
    const cashSumBeforeCredit = cashBeforeCredit.data!.reduce((sum, row) => sum + BigInt(row.amount_cents), BigInt(0));

    const credit = await runCommand(scenario.userA.client, scenario.workA, "a6000000-0000-4000-8000-000000000007", {
      version: 1, type: "apply_credit", occurredOn,
      creditEffectId: String(advance.data?.creditEffectId),
      allocations: [{ installmentId: installment.data!.id, amount: "50000" }],
    });
    expect(credit.error).toBeNull();
    expect(credit.data?.allocatedAmountCents).toBe("50000");

    const cashAfterCredit = await scenario.userA.client.from("cash_entries")
      .select("amount_cents").eq("work_id", scenario.workA);
    expect(cashAfterCredit.data!.reduce((sum, row) => sum + BigInt(row.amount_cents), BigInt(0))).toBe(cashSumBeforeCredit);

    const finalPayment = await runCommand(scenario.userA.client, scenario.workA, "a6000000-0000-4000-8000-000000000008", {
      version: 1, type: "pay", occurredOn, sourceKind: "cash", accountId, counterpartyId, amount: "500000",
      allocations: [{ installmentId: installment.data!.id, amount: "500000" }],
    });
    expect(finalPayment.error).toBeNull();

    const beforeTransfer = await scenario.userA.client.from("cash_entries")
      .select("amount_cents").eq("work_id", scenario.workA);
    const beforeTransferTotal = beforeTransfer.data!.reduce((sum, row) => sum + BigInt(row.amount_cents), BigInt(0));
    const transfer = await runCommand(scenario.userA.client, scenario.workA, "a6000000-0000-4000-8000-000000000009", {
      version: 1, type: "transfer", occurredOn, fromAccountId: accountId,
      toAccountId: destinationAccountId, amount: "100000",
    });
    expect(transfer.error).toBeNull();
    const afterTransfer = await scenario.userA.client.from("cash_entries")
      .select("amount_cents").eq("work_id", scenario.workA);
    expect(afterTransfer.data!.reduce((sum, row) => sum + BigInt(row.amount_cents), BigInt(0))).toBe(beforeTransferTotal);

    const directLoan = await runCommand(scenario.userA.client, scenario.workA, "a6000000-0000-4000-8000-000000000010", {
      version: 1, type: "draw_loan", occurredOn, amount: "300000",
      loan: { mode: "create", counterpartyId: lenderId, name: "Crédito direto", contractedPrincipalCents: "600000" },
      destination: { kind: "account", accountId },
    });
    expect(directLoan.error).toBeNull();
    const beforeDirectPayment = await scenario.userA.client.from("cash_entries")
      .select("amount_cents").eq("work_id", scenario.workA);
    const directCashTotal = beforeDirectPayment.data!.reduce((sum, row) => sum + BigInt(row.amount_cents), BigInt(0));
    const directPayment = await runCommand(scenario.userA.client, scenario.workA, "a6000000-0000-4000-8000-000000000011", {
      version: 1, type: "pay", occurredOn, sourceKind: "bank_direct", counterpartyId,
      loanId: String(directLoan.data?.loanId), amount: "250000",
      allocations: [{ installmentId: installment.data!.id, amount: "250000" }],
    });
    expect(directPayment.error).toBeNull();
    expect(directPayment.data?.cashAmountCents).toBe("0");
    const afterDirectPayment = await scenario.userA.client.from("cash_entries")
      .select("amount_cents").eq("work_id", scenario.workA);
    expect(afterDirectPayment.data!.reduce((sum, row) => sum + BigInt(row.amount_cents), BigInt(0))).toBe(directCashTotal);
    const directPaymentLedger = await scenario.userA.client.from("cash_entries")
      .select("id").eq("work_id", scenario.workA).eq("payment_id", String(directPayment.data?.paymentId));
    expect(directPaymentLedger.data).toHaveLength(0);
    const directDebt = await scenario.userA.client.from("loan_effects")
      .select("delta_cents").eq("work_id", scenario.workA).eq("loan_id", String(directLoan.data?.loanId));
    expect(directDebt.data!.reduce((sum, row) => sum + BigInt(row.delta_cents), BigInt(0))).toBe(BigInt(550000));

    const recognized = await scenario.userA.client.from("recognition_effects")
      .select("amount_delta_cents").eq("work_id", scenario.workA);
    const allocations = await scenario.userA.client.from("payment_allocations")
      .select("amount_cents").eq("work_id", scenario.workA);
    expect(recognized.data!.reduce((sum, row) => sum + BigInt(row.amount_delta_cents), BigInt(0))).toBe(BigInt(1000000));
    expect(allocations.data!.filter((row) => BigInt(row.amount_cents) > BigInt(0))
      .reduce((sum, row) => sum + BigInt(row.amount_cents), BigInt(0))).toBe(BigInt(1000000));
  });

  it("records a composed expense, lender-paid supplier draw and split loan repayment atomically", async () => {
    const funding = await runCommand(scenario.userA.client, scenario.workA, "a6000000-0000-4000-8000-000000000020", {
      version: 1, type: "fund", occurredOn, accountId, amount: "2000000",
      sourceName: "Recursos próprios", sourceType: "own",
    });
    expect(funding.error).toBeNull();

    const expense = await runCommand(scenario.userA.client, scenario.workA, "a6000000-0000-4000-8000-000000000021", {
      version: 1, type: "record_expense", occurredOn, counterpartyId,
      description: "Material recebido", totalAmountCents: "100000",
      items: [{ scopeItemId, quantity: "2", unitPrice: "500", recognizedQuantity: "2" }],
      installments: [{ dueOn: occurredOn, amount: "100000" }],
      payment: { sourceKind: "cash", accountId, amount: "25000", allocations: [{ installmentNumber: 1, amount: "25000" }] },
    });
    expect(expense.error).toBeNull();
    expect(expense.data?.totalAmountCents).toBe("100000");
    expect(expense.data?.recognizedAmountCents).toBe("100000");
    expect(expense.data?.paidAmountCents).toBe("25000");
    const installment = await scenario.userA.client.from("installments")
      .select("id").eq("work_id", scenario.workA).eq("obligation_id", String(expense.data?.obligationId)).single();
    expect(installment.error).toBeNull();

    const draw = await runCommand(scenario.userA.client, scenario.workA, "a6000000-0000-4000-8000-000000000022", {
      version: 1, type: "draw_loan", occurredOn, amount: "300000",
      loan: { mode: "create", counterpartyId: lenderId, name: "Crédito da obra", contractedPrincipalCents: "500000" },
      destination: { kind: "account", accountId },
    });
    expect(draw.error).toBeNull();
    const directDraw = await runCommand(scenario.userA.client, scenario.workA, "a6000000-0000-4000-8000-000000000023", {
      version: 1, type: "draw_loan", occurredOn, amount: "75000",
      loan: { mode: "existing", loanId: String(draw.data?.loanId) },
      destination: { kind: "supplier_payment", counterpartyId, allocations: [{ installmentId: installment.data!.id, amount: "75000" }] },
    });
    expect(directDraw.error).toBeNull();
    expect(directDraw.data?.cashAmountCents).toBe("0");
    const directPaymentCash = await scenario.userA.client.from("cash_entries")
      .select("id").eq("work_id", scenario.workA).eq("payment_id", String(directDraw.data?.paymentId));
    expect(directPaymentCash.data).toHaveLength(0);

    const directExpenseCommand = {
      version: 1, type: "record_expense", occurredOn, counterpartyId,
      description: "Material pago diretamente pelo banco", totalAmountCents: "100000",
      items: [{ scopeItemId, quantity: "2", unitPrice: "500", recognizedQuantity: "2" }],
      installments: [{ dueOn: occurredOn, amount: "100000" }],
      payment: {
        sourceKind: "bank_direct", loanId: String(draw.data?.loanId), amount: "50000",
        allocations: [{ installmentNumber: 1, amount: "50000" }],
      },
    };
    const directExpense = await runCommand(scenario.userA.client, scenario.workA, "a6000000-0000-4000-8000-000000000025", directExpenseCommand);
    expect(directExpense.error).toBeNull();
    expect(directExpense.data?.paidAmountCents).toBe("50000");
    const directExpenseRetry = await runCommand(scenario.userA.client, scenario.workA, "a6000000-0000-4000-8000-000000000025", directExpenseCommand);
    expect(directExpenseRetry.data?.eventId).toBe(directExpense.data?.eventId);
    const directExpenseCash = await scenario.userA.client.from("cash_entries")
      .select("id").eq("work_id", scenario.workA).eq("payment_id", String(directExpense.data?.paymentId));
    expect(directExpenseCash.data).toHaveLength(0);
    const directExpenseAllocations = await scenario.userA.client.from("payment_allocations")
      .select("amount_cents").eq("work_id", scenario.workA).eq("payment_id", String(directExpense.data?.paymentId));
    expect(directExpenseAllocations.data!.reduce((sum, row) => sum + BigInt(row.amount_cents), BigInt(0))).toBe(BigInt(50000));
    const principalEffect = await scenario.userA.client.from("loan_effects")
      .select("delta_cents").eq("work_id", scenario.workA).eq("finance_event_id", String(directExpense.data?.eventId));
    expect(principalEffect.data).toHaveLength(1);
    expect(principalEffect.data![0].delta_cents).toBe(50000);
    const overLimit = await runCommand(scenario.userA.client, scenario.workA, "a6000000-0000-4000-8000-000000000026", {
      ...directExpenseCommand,
      totalAmountCents: "80000",
      description: "Crédito remanescente insuficiente",
      items: [{ scopeItemId, quantity: "1", unitPrice: "800", recognizedQuantity: "1" }],
      installments: [{ dueOn: occurredOn, amount: "80000" }],
      payment: {
        sourceKind: "bank_direct", loanId: String(draw.data?.loanId), amount: "80000",
        allocations: [{ installmentNumber: 1, amount: "80000" }],
      },
    });
    expect(overLimit.error?.code).toBe("23514");

    const repayment = await runCommand(scenario.userA.client, scenario.workA, "a6000000-0000-4000-8000-000000000024", {
      version: 1, type: "repay_loan", occurredOn, loanId: String(draw.data?.loanId), accountId,
      principalCents: "100000", feeCents: "10000", feeScopeItemId: financingScopeItemId,
    });
    expect(repayment.error).toBeNull();
    expect(repayment.data?.principalCents).toBe("100000");
    expect(repayment.data?.feeCents).toBe("10000");

    const loanEffects = await scenario.userA.client.from("loan_effects")
      .select("delta_cents").eq("work_id", scenario.workA);
    expect(loanEffects.data!.reduce((sum, row) => sum + BigInt(row.delta_cents), BigInt(0))).toBe(BigInt(325000));
    const recognized = await scenario.userA.client.from("recognition_effects")
      .select("amount_delta_cents").eq("work_id", scenario.workA);
    expect(recognized.data!.reduce((sum, row) => sum + BigInt(row.amount_delta_cents), BigInt(0))).toBe(BigInt(210000));
    const cash = await scenario.userA.client.from("cash_entries")
      .select("amount_cents").eq("work_id", scenario.workA);
    expect(cash.data!.reduce((sum, row) => sum + BigInt(row.amount_cents), BigInt(0))).toBe(BigInt(2165000));
  });
});



