import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { saveProfessionalContract } from "../../src/modules/professionals/commands";
import type { Scenario } from "../helpers/scenario";
import { createScenario } from "../helpers/scenario";
import { deleteLocalBudgetFixtures, deleteLocalFinancialFixtures } from "../helpers/local-cleanup";
import { cleanupLocalProfessionalRows } from "../helpers/professional-cleanup";

type RpcValue = Record<string, unknown>;
type RpcResult = { data: RpcValue | null; error: { code?: string; message?: string } | null };

function today() {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(new Date());
}

function addDay(date: string) {
  const result = new Date(`${date}T12:00:00Z`);
  result.setUTCDate(result.getUTCDate() + 1);
  return result.toISOString().slice(0, 10);
}

async function rpc(client: SupabaseClient, name: string, args: Record<string, unknown>): Promise<RpcResult> {
  return (client as unknown as { rpc(name: string, args: Record<string, unknown>): Promise<RpcResult> }).rpc(name, args);
}

describe("professional contracts and measurements", () => {
  let scenario: Scenario;
  let scopeItemId: string;
  let accountId: string;
  let contractId: string;
  let counterpartyId: string;

  beforeEach(async () => {
    scenario = await createScenario();
    const category = await scenario.userA.client.from("categories")
      .insert({ work_id: scenario.workA, name: `Mão de obra ${randomUUID()}` }).select("id").single();
    if (category.error) throw category.error;
    const scope = await scenario.userA.client.from("scope_items").insert({
      work_id: scenario.workA, name: "Assentamento", item_type: "labor", cost_domain: "construction",
      category_id: category.data.id, unit: "m2",
    }).select("id").single();
    if (scope.error) throw scope.error;
    scopeItemId = scope.data.id;
    const account = await scenario.userA.client.from("financial_accounts")
      .insert({ work_id: scenario.workA, name: "Conta profissional", account_type: "checking" }).select("id").single();
    if (account.error) throw account.error;
    accountId = account.data.id;
  });

  afterEach(async () => {
    if (!scenario) return;
    cleanupLocalProfessionalRows(scenario.workA);
    deleteLocalFinancialFixtures([scenario.workA]);
    deleteLocalBudgetFixtures([scenario.workA]);
    await scenario.cleanup();
  });

  it("versions a contract, approves a draft once, and keeps partial payment separate from cost", async () => {
    const date = today();
    const created = await saveProfessionalContract(scenario.userA.client, {
      workId: scenario.workA, professionalName: "Equipe de revestimento",
      specialty: "Azulejista", validFrom: date,
      paymentTerms: "Vencimento definido em cada medição", reason: "Contrato inicial",
      lines: [{ scopeItemId, pricingMode: "unit", quantity: "10", unitPrice: "100.000000" }],
    });
    contractId = String(created.contractId);
    counterpartyId = String(created.counterpartyId);

    const amendment = await saveProfessionalContract(scenario.userA.client, {
      workId: scenario.workA, counterpartyId, professionalName: "Equipe de revestimento",
      specialty: "Azulejista", contractId, expectedVersion: 1, validFrom: date,
      paymentTerms: "Vencimento definido em cada medição", reason: "Preço revisado",
      lines: [{ scopeItemId, pricingMode: "unit", quantity: "10", unitPrice: "120.000000" }],
    });
    expect(amendment.versionNumber).toBe(2);
    const history = await rpc(scenario.userA.client, "professional_overview", { p_work_id: scenario.workA });
    expect(history.error).toBeNull();
    const historyContract = (history.data?.contracts as Array<Record<string, unknown>>)[0];
    const versions = historyContract.versions as Array<Record<string, unknown>>;
    expect(versions.map((version) => version.versionNumber)).toEqual([2, 1]);
    expect(versions.map((version) => version.reason)).toEqual(["Preço revisado", "Contrato inicial"]);

    const emptyReason = await rpc(scenario.userA.client, "save_professional_contract", {
      p_work_id: scenario.workA, p_counterparty_id: counterpartyId, p_professional_name: "Equipe de revestimento",
      p_specialty: "Azulejista", p_phone: null, p_email: null, p_profile_notes: null, p_contract_id: contractId,
      p_expected_version: 2, p_valid_from: date, p_valid_until: null,
      p_payment_terms: "Vencimento definido em cada medição", p_reason: "  ",
      p_lines: [{ scopeItemId, pricingMode: "unit", quantity: "10", unitPrice: "130.000000" }],
    });
    expect(emptyReason.error?.code).toBe("22023");
    const staleVersion = await rpc(scenario.userA.client, "save_professional_contract", {
      p_work_id: scenario.workA, p_counterparty_id: counterpartyId, p_professional_name: "Equipe de revestimento",
      p_specialty: "Azulejista", p_phone: null, p_email: null, p_profile_notes: null, p_contract_id: contractId,
      p_expected_version: 1, p_valid_from: date, p_valid_until: null,
      p_payment_terms: "Vencimento definido em cada medição", p_reason: "Aditivo com versão desatualizada",
      p_lines: [{ scopeItemId, pricingMode: "unit", quantity: "10", unitPrice: "130.000000" }],
    });
    expect(staleVersion.error?.code).toBe("40001");

    const line = await scenario.userA.client.from("professional_contract_lines").select("id")
      .eq("work_id", scenario.workA).eq("contract_version_id", String(amendment.contractVersionId)).single();
    if (line.error) throw line.error;
    const draft = await rpc(scenario.userA.client, "create_professional_measurement", {
      p_work_id: scenario.workA, p_contract_id: contractId, p_measured_on: date,
      p_lines: [{ contractLineId: line.data.id, quantity: "2" }],
    });
    expect(draft.error).toBeNull();
    const blockedAmendment = await rpc(scenario.userA.client, "save_professional_contract", {
      p_work_id: scenario.workA, p_counterparty_id: counterpartyId, p_professional_name: "Equipe de revestimento",
      p_specialty: "Azulejista", p_phone: null, p_email: null, p_profile_notes: null, p_contract_id: contractId,
      p_expected_version: 2, p_valid_from: date, p_valid_until: null,
      p_payment_terms: "Vencimento definido em cada medição", p_reason: "Aditivo com rascunho aberto",
      p_lines: [{ scopeItemId, pricingMode: "unit", quantity: "10", unitPrice: "130.000000" }],
    });
    expect(blockedAmendment.error?.code).toBe("23514");
    const edited = await rpc(scenario.userA.client, "update_professional_measurement", {
      p_work_id: scenario.workA, p_measurement_id: String(draft.data?.measurementId), p_expected_revision: 1,
      p_measured_on: date, p_lines: [{ contractLineId: line.data.id, quantity: "2" }],
    });
    expect(edited.error).toBeNull();
    expect(edited.data?.revision).toBe(2);
    const funded = await rpc(scenario.userA.client, "execute_financial_command", {
      p_work_id: scenario.workA, p_key: randomUUID(), p_command: {
        version: 1, type: "fund", occurredOn: date, accountId, amount: "50000", sourceName: "Reserva", sourceType: "own",
      },
    });
    expect(funded.error).toBeNull();
    const approvalKey = randomUUID();
    const approvalArgs = {
      p_work_id: scenario.workA, p_measurement_id: String(draft.data?.measurementId), p_expected_revision: 2,
      p_due_on: date, p_idempotency_key: approvalKey,
    };
    const approved = await rpc(scenario.userA.client, "approve_professional_measurement", approvalArgs);
    expect(approved.error).toBeNull();
    expect(approved.data?.amountCents).toBe("24000");
    const retry = await rpc(scenario.userA.client, "approve_professional_measurement", approvalArgs);
    expect(retry.data?.eventId).toBe(approved.data?.eventId);
    const changedRetry = await rpc(scenario.userA.client, "approve_professional_measurement", { ...approvalArgs, p_due_on: addDay(date) });
    expect(changedRetry.error?.code).toBe("23505");
    const events = await scenario.userA.client.from("finance_events").select("id")
      .eq("work_id", scenario.workA).eq("type", "record_expense");
    expect(events.data).toHaveLength(1);
    const installment = await scenario.userA.client.from("installments").select("id")
      .eq("work_id", scenario.workA).eq("obligation_id", String(approved.data?.obligationId)).single();
    if (installment.error) throw installment.error;
    const payment = await rpc(scenario.userA.client, "execute_financial_command", {
      p_work_id: scenario.workA, p_key: randomUUID(), p_command: {
        version: 1, type: "pay", sourceKind: "cash", occurredOn: date, accountId, counterpartyId,
        amount: "5000", allocations: [{ installmentId: installment.data.id, amount: "5000" }],
      },
    });
    expect(payment.error).toBeNull();
    const recognized = await scenario.userA.client.from("recognition_effects").select("amount_delta_cents").eq("work_id", scenario.workA);
    expect(recognized.data?.reduce((sum, row) => sum + BigInt(row.amount_delta_cents), BigInt(0))).toBe(BigInt(24000));
    const remaining = await rpc(scenario.userA.client, "financial_summary", { p_work_id: scenario.workA, p_as_of: date });
    expect(remaining.error).toBeNull();
    expect((remaining.data as Record<string, unknown>)?.payableCents).toBe("19000");
  });

  it("pages overview records per contract and keeps totals complete", async () => {
    const date = today();
    const first = await saveProfessionalContract(scenario.userA.client, {
      workId: scenario.workA, professionalName: "Equipe com muitas medições",
      specialty: "Pedreiro", validFrom: date, paymentTerms: "Vencimento definido em cada medição", reason: "Contrato inicial",
      lines: [{ scopeItemId, pricingMode: "unit", quantity: "10", unitPrice: "100.000000" }],
    });
    const second = await saveProfessionalContract(scenario.userA.client, {
      workId: scenario.workA, professionalName: "Equipe pequena",
      specialty: "Eletricista", validFrom: date, paymentTerms: "Vencimento definido em cada medição", reason: "Contrato inicial",
      lines: [{ scopeItemId, pricingMode: "unit", quantity: "10", unitPrice: "100.000000" }],
    });
    const lineFor = async (versionId: unknown) => {
      const row = await scenario.userA.client.from("professional_contract_lines").select("id")
        .eq("work_id", scenario.workA).eq("contract_version_id", String(versionId)).single();
      if (row.error) throw row.error;
      return row.data.id;
    };
    const [firstLine, secondLine] = [await lineFor(first.contractVersionId), await lineFor(second.contractVersionId)];
    for (let index = 0; index < 30; index += 1) {
      const created = await rpc(scenario.userA.client, "create_professional_measurement", {
        p_work_id: scenario.workA, p_contract_id: String(first.contractId), p_measured_on: date,
        p_lines: [{ contractLineId: firstLine, quantity: "1" }],
      });
      expect(created.error).toBeNull();
    }
    const single = await rpc(scenario.userA.client, "create_professional_measurement", {
      p_work_id: scenario.workA, p_contract_id: String(second.contractId), p_measured_on: date,
      p_lines: [{ contractLineId: secondLine, quantity: "1" }],
    });
    expect(single.error).toBeNull();

    const paged = await rpc(scenario.userA.client, "professional_overview", { p_work_id: scenario.workA, p_limit_per_contract: 25 });
    expect(paged.error).toBeNull();
    const overview = paged.data as { measurements: Array<{ contractId: string }>; contracts: Array<{ id: string; totals: { measurements: number } }> };
    expect(overview.measurements.filter((item) => item.contractId === String(first.contractId))).toHaveLength(25);
    expect(overview.measurements.filter((item) => item.contractId === String(second.contractId))).toHaveLength(1);
    expect(overview.contracts.find((item) => item.id === String(first.contractId))?.totals.measurements).toBe(30);
    expect((await rpc(scenario.userA.client, "professional_overview", { p_work_id: scenario.workA, p_limit_per_contract: 101 })).error).not.toBeNull();
  });

  it("isolates professional read models between owners", async () => {
    const date = today();
    const created = await rpc(scenario.userA.client, "save_professional_contract", {
      p_work_id: scenario.workA, p_counterparty_id: null, p_professional_name: "Profissional de teste",
      p_specialty: "Serviço", p_phone: null, p_email: null, p_profile_notes: null, p_contract_id: null,
      p_expected_version: null, p_valid_from: date, p_valid_until: null,
      p_payment_terms: "Vencimento em cada medição", p_reason: "Contrato inicial",
      p_lines: [{ scopeItemId, pricingMode: "daily", quantity: "4", unitPrice: "250.000000" }],
    });
    expect(created.error).toBeNull();
    contractId = String(created.data?.contractId);
    counterpartyId = String(created.data?.counterpartyId);
    const overviewForOwner = await rpc(scenario.userA.client, "professional_overview", { p_work_id: scenario.workA });
    expect(overviewForOwner.error).toBeNull();
    expect((overviewForOwner.data?.contracts as Array<Record<string, unknown>>)[0]?.professionalName).toBe("Profissional de teste");
    const overviewForOtherOwner = await rpc(scenario.userB.client, "professional_overview", { p_work_id: scenario.workA });
    expect(overviewForOtherOwner.error?.code).toBe("42501");
    const hidden = await scenario.userB.client.from("professional_contracts").select("id").eq("work_id", scenario.workA);
    expect(hidden.error).toBeNull();
    expect(hidden.data).toEqual([]);
  });

  it("approves, pays, advances, applies credit and cancels through the existing financial ledger", async () => {
    const date = today();
    const contract = await rpc(scenario.userA.client, "save_professional_contract", {
      p_work_id: scenario.workA, p_counterparty_id: null, p_professional_name: "Profissional completo",
      p_specialty: "Serviço", p_phone: null, p_email: null, p_profile_notes: null, p_contract_id: null,
      p_expected_version: null, p_valid_from: date, p_valid_until: null,
      p_payment_terms: "Vencimento informado", p_reason: "Contrato inicial",
      p_lines: [{ scopeItemId, pricingMode: "unit", quantity: "10", unitPrice: "10.000000" }],
    });
    expect(contract.error).toBeNull();
    contractId = String(contract.data?.contractId);
    counterpartyId = String(contract.data?.counterpartyId);
    const line = await scenario.userA.client.from("professional_contract_lines").select("id")
      .eq("work_id", scenario.workA).eq("contract_version_id", String(contract.data?.contractVersionId)).single();
    if (line.error) throw line.error;
    const fund = await rpc(scenario.userA.client, "execute_financial_command", {
      p_work_id: scenario.workA, p_key: randomUUID(), p_command: {
        version: 1, type: "fund", occurredOn: date, accountId, amount: "100000", sourceName: "Recursos próprios", sourceType: "own",
      },
    });
    expect(fund.error).toBeNull();
    const draft = await rpc(scenario.userA.client, "create_professional_measurement", {
      p_work_id: scenario.workA, p_contract_id: contractId, p_measured_on: date,
      p_lines: [{ contractLineId: line.data.id, quantity: "4" }],
    });
    expect(draft.error).toBeNull();
    const approved = await rpc(scenario.userA.client, "approve_professional_measurement", {
      p_work_id: scenario.workA, p_measurement_id: String(draft.data?.measurementId), p_expected_revision: 1,
      p_due_on: date, p_idempotency_key: randomUUID(),
    });
    expect(approved.error).toBeNull();
    expect(approved.data?.amountCents).toBe("4000");
    const installment = await scenario.userA.client.from("installments").select("id")
      .eq("work_id", scenario.workA).eq("obligation_id", String(approved.data?.obligationId)).single();
    if (installment.error) throw installment.error;

    const partialPayment = await rpc(scenario.userA.client, "execute_financial_command", {
      p_work_id: scenario.workA, p_key: randomUUID(), p_command: {
        version: 1, type: "pay", sourceKind: "cash", occurredOn: date, accountId, counterpartyId,
        amount: "1000", allocations: [{ installmentId: installment.data.id, amount: "1000" }],
      },
    });
    expect(partialPayment.error).toBeNull();
    const advance = await rpc(scenario.userA.client, "record_professional_advance", {
      p_work_id: scenario.workA, p_contract_id: contractId, p_account_id: accountId,
      p_amount_cents: "500", p_occurred_on: date, p_reason: "Adiantamento", p_idempotency_key: randomUUID(),
    });
    expect(advance.error).toBeNull();
    const apply = await rpc(scenario.userA.client, "apply_professional_credit", {
      p_work_id: scenario.workA, p_contract_id: contractId, p_credit_effect_id: String(advance.data?.creditEffectId),
      p_installment_id: installment.data.id, p_amount_cents: "500", p_occurred_on: date, p_idempotency_key: randomUUID(),
    });
    expect(apply.error).toBeNull();

    const cancelDraft = await rpc(scenario.userA.client, "create_professional_measurement", {
      p_work_id: scenario.workA, p_contract_id: contractId, p_measured_on: date,
      p_lines: [{ contractLineId: line.data.id, quantity: "1" }],
    });
    expect(cancelDraft.error).toBeNull();
    const cancelApproved = await rpc(scenario.userA.client, "approve_professional_measurement", {
      p_work_id: scenario.workA, p_measurement_id: String(cancelDraft.data?.measurementId), p_expected_revision: 1,
      p_due_on: date, p_idempotency_key: randomUUID(),
    });
    expect(cancelApproved.error).toBeNull();
    const cancelled = await rpc(scenario.userA.client, "cancel_professional_measurement", {
      p_work_id: scenario.workA, p_measurement_id: String(cancelDraft.data?.measurementId), p_expected_revision: 1,
      p_cancelled_on: date, p_reason: "Serviço cancelado antes do pagamento", p_idempotency_key: randomUUID(),
    });
    expect(cancelled.error).toBeNull();
    expect(cancelled.data?.status).toBe("cancelled");
    const effects = await scenario.userA.client.from("recognition_effects").select("amount_delta_cents").eq("work_id", scenario.workA);
    expect(effects.error).toBeNull();
    expect(effects.data?.reduce((sum, effect) => sum + BigInt(effect.amount_delta_cents), BigInt(0))).toBe(BigInt(4000));
    const cash = await scenario.userA.client.from("cash_entries").select("amount_cents").eq("work_id", scenario.workA);
    expect(cash.error).toBeNull();
    expect(cash.data?.reduce((sum, entry) => sum + BigInt(entry.amount_cents), BigInt(0))).toBe(BigInt(98500));
    const overview = await rpc(scenario.userA.client, "professional_overview", { p_work_id: scenario.workA });
    expect(overview.error).toBeNull();
    expect((overview.data?.measurements as Array<Record<string, unknown>>).some((item) => item.id === cancelDraft.data?.measurementId && item.status === "cancelled")).toBe(true);
  });
});
