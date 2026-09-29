import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Scenario } from "../helpers/scenario";
import { createScenario } from "../helpers/scenario";
import { deleteLocalBudgetFixtures } from "../helpers/local-cleanup";

const PROJECT_ID = "construlink-local-20260928-a83d";
type CommandResult = { data: Record<string, unknown> | null; error: { code?: string; message?: string } | null };
type Command = Record<string, unknown>;

async function runCommand(client: SupabaseClient, workId: string, command: Command, key = randomUUID()): Promise<CommandResult> {
  const rpcClient = client as unknown as { rpc(name: string, args: Record<string, unknown>): Promise<CommandResult> };
  return rpcClient.rpc("execute_financial_command", { p_work_id: workId, p_key: key, p_command: command });
}

function today(): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(new Date());
}

function cleanAdjustmentFixture(workId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(workId)) throw new Error("Invalid work fixture ID.");
  const root = process.cwd();
  const config = readFileSync(resolve(root, "supabase/config.toml"), "utf8");
  if (!config.includes(`project_id = "${PROJECT_ID}"`)) throw new Error("Refusing cleanup outside Construlink local.");
  const sql = `do $cleanup$
  declare v_rows integer;
  begin
    alter table public.audit_log disable trigger audit_log_immutable;
    alter table public.command_requests disable trigger command_requests_immutable;
    alter table public.cash_entries disable trigger cash_entries_immutable;
    alter table public.payment_allocations disable trigger payment_allocations_immutable;
    alter table public.supplier_credit_effects disable trigger supplier_credit_effects_immutable;
    alter table public.supplier_credit_claim_decisions disable trigger supplier_credit_claim_decisions_immutable;
    alter table public.supplier_credit_claims disable trigger supplier_credit_claims_immutable;
    alter table public.payments disable trigger payments_immutable;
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
    delete from public.supplier_credit_claim_decisions where work_id = '${workId}'::uuid;
    delete from public.supplier_credit_claims where work_id = '${workId}'::uuid;
    loop
      delete from public.supplier_credit_effects as effect
      where effect.work_id = '${workId}'::uuid
        and not exists (select 1 from public.supplier_credit_effects as child
          where child.work_id=effect.work_id and child.source_effect_id=effect.id);
      get diagnostics v_rows = row_count;
      exit when v_rows = 0;
    end loop;
    delete from public.payments where work_id = '${workId}'::uuid;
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
    loop
      update public.finance_events set source_event_id=null where work_id='${workId}'::uuid and source_event_id is not null;
      delete from public.finance_events as event
      where event.work_id='${workId}'::uuid and not exists (select 1 from public.finance_events as child
        where child.work_id=event.work_id and child.source_event_id=event.id);
      get diagnostics v_rows = row_count;
      exit when v_rows = 0;
    end loop;
    alter table public.audit_log enable trigger audit_log_immutable;
    alter table public.command_requests enable trigger command_requests_immutable;
    alter table public.cash_entries enable trigger cash_entries_immutable;
    alter table public.payment_allocations enable trigger payment_allocations_immutable;
    alter table public.supplier_credit_effects enable trigger supplier_credit_effects_immutable;
    alter table public.supplier_credit_claim_decisions enable trigger supplier_credit_claim_decisions_immutable;
    alter table public.supplier_credit_claims enable trigger supplier_credit_claims_immutable;
    alter table public.payments enable trigger payments_immutable;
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

describe("financial adjustment RPCs", () => {
  let scenario: Scenario;
  let counterpartyId: string;
  let accountId: string;
  let scopeItemId: string;
  const occurredOn = today();

  beforeEach(async () => {
    scenario = await createScenario();
    const counterparty = await scenario.userA.client.from("counterparties")
      .insert({ work_id: scenario.workA, name: "Fornecedor de ajustes" }).select("id").single();
    if (counterparty.error) throw counterparty.error;
    counterpartyId = counterparty.data.id;
    const account = await scenario.userA.client.from("financial_accounts")
      .insert({ work_id: scenario.workA, name: "Conta para ajustes", account_type: "checking" }).select("id").single();
    if (account.error) throw account.error;
    accountId = account.data.id;
    const category = await scenario.userA.client.from("categories")
      .insert({ work_id: scenario.workA, name: "Materiais" }).select("id").single();
    if (category.error) throw category.error;
    const scope = await scenario.userA.client.from("scope_items").insert({
      work_id: scenario.workA, name: "Material", item_type: "material", cost_domain: "construction",
      category_id: category.data.id, unit: "un",
    }).select("id").single();
    if (scope.error) throw scope.error;
    scopeItemId = scope.data.id;
    const funding = await runCommand(scenario.userA.client, scenario.workA, {
      version: 1, type: "fund", occurredOn, accountId, amount: "1000000",
      sourceName: "Recursos de teste", sourceType: "own",
    });
    if (funding.error) throw funding.error;
  });

  afterEach(async () => {
    if (!scenario) return;
    cleanAdjustmentFixture(scenario.workA);
    deleteLocalBudgetFixtures([scenario.workA, scenario.workB]);
    await scenario.cleanup();
  });

  async function createOperation(quantity: string, unitPrice: string, recognized: boolean) {
    const commitment = await runCommand(scenario.userA.client, scenario.workA, {
      version: 1, type: "confirm_commitment", occurredOn, counterpartyId,
      items: [{ scopeItemId, quantity, unitPrice }],
    });
    if (commitment.error) throw commitment.error;
    const operationId = String(commitment.data?.operationId);
    const totalCents = (BigInt(quantity) * BigInt(unitPrice) * BigInt(100)).toString();
    // Values in these tests use integral quantities and prices, so the cent conversion is exact.
    const obligation = await runCommand(scenario.userA.client, scenario.workA, {
      version: 1, type: "create_obligation", occurredOn, operationId, expectedVersion: 2, counterpartyId,
      installments: [{ dueOn: occurredOn, amount: (BigInt(totalCents) / BigInt(2)).toString() },
        { dueOn: occurredOn, amount: (BigInt(totalCents) - BigInt(totalCents) / BigInt(2)).toString() }],
    });
    if (obligation.error) throw obligation.error;
    const operationItemId = (commitment.data?.operationItemIds as string[])[0];
    if (recognized) {
      const receipt = await runCommand(scenario.userA.client, scenario.workA, {
        version: 1, type: "recognize", occurredOn, operationId, expectedVersion: 3,
        items: [{ operationItemId, quantity }],
      });
      if (receipt.error) throw receipt.error;
    }
    const installments = await scenario.userA.client.from("installments").select("id,installment_number")
      .eq("work_id", scenario.workA).eq("obligation_id", String(obligation.data?.obligationId))
      .order("installment_number");
    if (installments.error) throw installments.error;
    return { operationId, operationItemId, installments: installments.data, totalCents };
  }

  it("separates returned cost, pending/accepted credit, refund cash and credit consumption", async () => {
    const item = await createOperation("2", "100", true);
    const payment = await runCommand(scenario.userA.client, scenario.workA, {
      version: 1, type: "pay", occurredOn, sourceKind: "cash", accountId, counterpartyId,
      amount: "5000", allocations: [{ installmentId: item.installments[0]!.id, amount: "5000" }],
    });
    expect(payment.error).toBeNull();
    const paymentId = String(payment.data?.paymentId);
    const returned = {
      version: 1, type: "return", occurredOn, operationId: item.operationId, expectedVersion: 4,
      reason: "Uma unidade devolvida", creditStatus: "claimed",
      items: [{
        operationItemId: item.operationItemId, quantity: "1", amountCents: "10000",
        obligationAdjustments: [{ installmentId: item.installments[0]!.id, amountCents: "5000" }],
        creditAllocations: [{ paymentId, amountCents: "5000" }],
      }],
    };
    const returnKey = randomUUID();
    const firstReturn = await runCommand(scenario.userA.client, scenario.workA, returned, returnKey);
    const retryReturn = await runCommand(scenario.userA.client, scenario.workA, returned, returnKey);
    expect(firstReturn.error).toBeNull();
    expect(retryReturn.data?.eventId).toBe(firstReturn.data?.eventId);
    expect(firstReturn.data?.returnedAmountCents).toBe("10000");
    const claimId = (firstReturn.data?.creditClaimIds as string[])[0]!;
    const cost = await scenario.userA.client.from("recognition_effects").select("amount_delta_cents").eq("work_id", scenario.workA);
    expect(cost.error).toBeNull();
    expect(cost.data!.reduce((sum, row) => sum + BigInt(row.amount_delta_cents), BigInt(0))).toBe(BigInt(10000));

    const claimedCreditAttempt = await runCommand(scenario.userA.client, scenario.workA, {
      version: 1, type: "apply_credit", occurredOn, creditEffectId: claimId,
      allocations: [{ installmentId: item.installments[1]!.id, amount: "1" }],
    });
    expect(claimedCreditAttempt.error).not.toBeNull();

    const accepted = {
      version: 1, type: "adjust", mode: "accept_credit", occurredOn,
      claimId, amountCents: "3000", reason: "Fornecedor aceitou parte do crédito",
    };
    const acceptKey = randomUUID();
    const firstAcceptance = await runCommand(scenario.userA.client, scenario.workA, accepted, acceptKey);
    const retryAcceptance = await runCommand(scenario.userA.client, scenario.workA, accepted, acceptKey);
    expect(firstAcceptance.error).toBeNull();
    expect(retryAcceptance.data?.eventId).toBe(firstAcceptance.data?.eventId);
    const repeatedAcceptance = await runCommand(scenario.userA.client, scenario.workA, {
      ...accepted, amountCents: "3000",
    });
    expect(repeatedAcceptance.error).not.toBeNull();
    const acceptedEffect = await scenario.userA.client.from("supplier_credit_effects").select("id")
      .eq("work_id", scenario.workA).eq("finance_event_id", String(firstAcceptance.data?.eventId)).single();
    expect(acceptedEffect.error).toBeNull();
    const refund = await runCommand(scenario.userA.client, scenario.workA, {
      version: 1, type: "refund", occurredOn, creditEffectId: acceptedEffect.data!.id,
      accountId, amountCents: "3000", reason: "Fornecedor devolveu parte do valor",
    });
    expect(refund.error).toBeNull();
    const duplicateRefund = await runCommand(scenario.userA.client, scenario.workA, {
      version: 1, type: "refund", occurredOn, creditEffectId: acceptedEffect.data!.id,
      accountId, amountCents: "1", reason: "Tentativa de reembolso duplicado",
    });
    expect(duplicateRefund.error).not.toBeNull();

    const refundReversal = await runCommand(scenario.userA.client, scenario.workA, {
      version: 1, type: "reverse", occurredOn, sourceEventId: String(refund.data?.eventId),
      paymentId: String(refund.data?.paymentId), amountCents: "1000", allocations: [],
      reason: "Reembolso estornado parcialmente",
    });
    expect(refundReversal.error).toBeNull();
    const excessiveRefundReversal = await runCommand(scenario.userA.client, scenario.workA, {
      version: 1, type: "reverse", occurredOn, sourceEventId: String(refund.data?.eventId),
      paymentId: String(refund.data?.paymentId), amountCents: "2500", allocations: [],
      reason: "Tentativa de estorno acima do saldo restante",
    });
    expect(excessiveRefundReversal.error).not.toBeNull();

    const remainderAcceptance = await runCommand(scenario.userA.client, scenario.workA, {
      ...accepted, amountCents: "2000",
    });
    expect(remainderAcceptance.error).toBeNull();
    const remainderEffect = await scenario.userA.client.from("supplier_credit_effects").select("id")
      .eq("work_id", scenario.workA).eq("finance_event_id", String(remainderAcceptance.data?.eventId)).single();
    expect(remainderEffect.error).toBeNull();
    const applied = await runCommand(scenario.userA.client, scenario.workA, {
      version: 1, type: "apply_credit", occurredOn, creditEffectId: remainderEffect.data!.id,
      allocations: [{ installmentId: item.installments[1]!.id, amount: "2000" }],
    });
    expect(applied.error).toBeNull();
    const refundConsumedCredit = await runCommand(scenario.userA.client, scenario.workA, {
      version: 1, type: "refund", occurredOn, creditEffectId: remainderEffect.data!.id,
      accountId, amountCents: "1", reason: "Crédito já aplicado",
    });
    expect(refundConsumedCredit.error).not.toBeNull();
    const refundCash = await scenario.userA.client.from("cash_entries").select("amount_cents")
      .eq("work_id", scenario.workA).eq("finance_event_id", String(refund.data?.eventId)).single();
    expect(refundCash.data?.amount_cents).toBe(3000);
    const finalCost = await scenario.userA.client.from("recognition_effects").select("amount_delta_cents").eq("work_id", scenario.workA);
    expect(finalCost.data!.reduce((sum, row) => sum + BigInt(row.amount_delta_cents), BigInt(0))).toBe(BigInt(10000));
  });

  it("cancels only unexecuted open obligations and preserves partial cancellations", async () => {
    const item = await createOperation("2", "100", false);
    const first = await runCommand(scenario.userA.client, scenario.workA, {
      version: 1, type: "cancel", occurredOn, operationId: item.operationId, expectedVersion: 3,
      reason: "Parte do pedido cancelada",
      items: [{ operationItemId: item.operationItemId, quantity: "0.5", amountCents: "5000",
        obligationAdjustments: [{ installmentId: item.installments[0]!.id, amountCents: "5000" }] }],
    });
    expect(first.error).toBeNull();
    const second = await runCommand(scenario.userA.client, scenario.workA, {
      version: 1, type: "cancel", occurredOn, operationId: item.operationId, expectedVersion: 4,
      reason: "Saldo do pedido cancelado",
      items: [{ operationItemId: item.operationItemId, quantity: "1.5", amountCents: "15000",
        obligationAdjustments: [
          { installmentId: item.installments[0]!.id, amountCents: "5000" },
          { installmentId: item.installments[1]!.id, amountCents: "10000" },
        ] }],
    });
    expect(second.error).toBeNull();
    const operation = await scenario.userA.client.from("operations").select("status,version")
      .eq("work_id", scenario.workA).eq("id", item.operationId).single();
    expect(operation.data).toMatchObject({ status: "cancelled", version: 5 });
    const commitments = await scenario.userA.client.from("commitment_effects").select("quantity_delta,amount_delta_cents")
      .eq("work_id", scenario.workA).eq("operation_item_id", item.operationItemId);
    expect(commitments.data!.reduce((sum, row) => sum + Number(row.quantity_delta), 0)).toBe(0);
    expect(commitments.data!.reduce((sum, row) => sum + BigInt(row.amount_delta_cents), BigInt(0))).toBe(BigInt(0));
  });

  it("keeps rejected return claims unavailable and closed to later acceptance", async () => {
    const item = await createOperation("1", "100", true);
    const payment = await runCommand(scenario.userA.client, scenario.workA, {
      version: 1, type: "pay", occurredOn, sourceKind: "cash", accountId, counterpartyId,
      amount: "4000", allocations: [{ installmentId: item.installments[0]!.id, amount: "4000" }],
    });
    expect(payment.error).toBeNull();
    const returned = await runCommand(scenario.userA.client, scenario.workA, {
      version: 1, type: "return", occurredOn, operationId: item.operationId, expectedVersion: 4,
      reason: "Devolução com crédito sujeito à confirmação", creditStatus: "claimed",
      items: [{
        operationItemId: item.operationItemId, quantity: "1", amountCents: "10000",
        obligationAdjustments: [
          { installmentId: item.installments[0]!.id, amountCents: "1000" },
          { installmentId: item.installments[1]!.id, amountCents: "5000" },
        ],
        creditAllocations: [{ paymentId: String(payment.data?.paymentId), amountCents: "4000" }],
      }],
    });
    expect(returned.error).toBeNull();
    const claimId = (returned.data?.creditClaimIds as string[])[0]!;
    const rejection = await runCommand(scenario.userA.client, scenario.workA, {
      version: 1, type: "adjust", mode: "reject_credit", occurredOn, claimId,
      amountCents: "4000", reason: "Fornecedor não reconheceu o crédito",
    });
    expect(rejection.error).toBeNull();
    const grant = await scenario.userA.client.from("supplier_credit_effects").select("id")
      .eq("work_id", scenario.workA).eq("finance_event_id", String(rejection.data?.eventId));
    expect(grant.data).toEqual([]);
    const acceptedLater = await runCommand(scenario.userA.client, scenario.workA, {
      version: 1, type: "adjust", mode: "accept_credit", occurredOn, claimId,
      amountCents: "1", reason: "Tentativa de aceitar crédito rejeitado",
    });
    expect(acceptedLater.error).not.toBeNull();
    const applyRejectedClaim = await runCommand(scenario.userA.client, scenario.workA, {
      version: 1, type: "apply_credit", occurredOn, creditEffectId: claimId,
      allocations: [{ installmentId: item.installments[0]!.id, amount: "1" }],
    });
    expect(applyRejectedClaim.error).not.toBeNull();
  });

  it("applies an item discount to recognized cost and records paid excess as accepted credit", async () => {
    const item = await createOperation("1", "100", true);
    const payment = await runCommand(scenario.userA.client, scenario.workA, {
      version: 1, type: "pay", occurredOn, sourceKind: "cash", accountId, counterpartyId,
      amount: "2000", allocations: [{ installmentId: item.installments[0]!.id, amount: "2000" }],
    });
    expect(payment.error).toBeNull();
    const beforeCash = await scenario.userA.client.from("cash_entries").select("amount_cents").eq("work_id", scenario.workA);
    const beforeCashTotal = beforeCash.data!.reduce((sum, row) => sum + BigInt(row.amount_cents), BigInt(0));
    const discount = await runCommand(scenario.userA.client, scenario.workA, {
      version: 1, type: "adjust", mode: "discount", occurredOn, operationId: item.operationId,
      expectedVersion: 4, reason: "Desconto comercial acordado",
      items: [{ operationItemId: item.operationItemId, amountCents: "1000",
        obligationAdjustments: [{ installmentId: item.installments[0]!.id, amountCents: "500" }],
        creditAllocations: [{ paymentId: String(payment.data?.paymentId), amountCents: "500" }] }],
    });
    expect(discount.error).toBeNull();
    expect(discount.data?.decidedAmountCents).toBe("1000");
    const recognition = await scenario.userA.client.from("recognition_effects").select("amount_delta_cents")
      .eq("work_id", scenario.workA).eq("operation_item_id", item.operationItemId);
    expect(recognition.data!.reduce((sum, row) => sum + BigInt(row.amount_delta_cents), BigInt(0))).toBe(BigInt(9000));
    const acceptedClaim = await scenario.userA.client.from("supplier_credit_claims")
      .select("id").eq("work_id", scenario.workA).eq("finance_event_id", String(discount.data?.eventId)).single();
    expect(acceptedClaim.error).toBeNull();
    const decision = await scenario.userA.client.from("supplier_credit_claim_decisions").select("decision,amount_cents")
      .eq("work_id", scenario.workA).eq("claim_id", acceptedClaim.data!.id).single();
    expect(decision.data).toMatchObject({ decision: "accept", amount_cents: 500 });
    const afterCash = await scenario.userA.client.from("cash_entries").select("amount_cents").eq("work_id", scenario.workA);
    expect(afterCash.data!.reduce((sum, row) => sum + BigInt(row.amount_cents), BigInt(0))).toBe(beforeCashTotal);
  });

  it("partially reverses cash settlement, reopens the installment and retains recognized cost", async () => {
    const item = await createOperation("1", "50", true);
    const paid = await runCommand(scenario.userA.client, scenario.workA, {
      version: 1, type: "pay", occurredOn, sourceKind: "cash", accountId, counterpartyId,
      amount: "2500", allocations: [{ installmentId: item.installments[0]!.id, amount: "2500" }],
    });
    expect(paid.error).toBeNull();
    const reverse = {
      version: 1, type: "reverse", occurredOn, sourceEventId: String(paid.data?.eventId),
      paymentId: String(paid.data?.paymentId), amountCents: "2000",
      allocations: [{ installmentId: item.installments[0]!.id, amountCents: "2000" }],
      reason: "Estorno parcial de lançamento incorreto",
    };
    const reversed = await runCommand(scenario.userA.client, scenario.workA, reverse);
    expect(reversed.error).toBeNull();
    const repeated = await runCommand(scenario.userA.client, scenario.workA, {
      ...reverse, amountCents: "4000", allocations: [{ installmentId: item.installments[0]!.id, amountCents: "4000" }],
    });
    expect(repeated.error).not.toBeNull();
    const allocations = await scenario.userA.client.from("payment_allocations").select("amount_cents")
      .eq("work_id", scenario.workA).eq("installment_id", item.installments[0]!.id);
    expect(allocations.data!.reduce((sum, row) => sum + BigInt(row.amount_cents), BigInt(0))).toBe(BigInt(500));
    const cash = await scenario.userA.client.from("cash_entries").select("amount_cents")
      .eq("work_id", scenario.workA).eq("payment_id", String(paid.data?.paymentId));
    expect(cash.data!.reduce((sum, row) => sum + BigInt(row.amount_cents), BigInt(0))).toBe(BigInt(-500));
    const cost = await scenario.userA.client.from("recognition_effects").select("amount_delta_cents")
      .eq("work_id", scenario.workA).eq("operation_item_id", item.operationItemId);
    expect(cost.data!.reduce((sum, row) => sum + BigInt(row.amount_delta_cents), BigInt(0))).toBe(BigInt(5000));
  });
});
