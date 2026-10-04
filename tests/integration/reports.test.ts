import { afterEach, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Scenario } from "../helpers/scenario";
import { createScenario } from "../helpers/scenario";
import { deleteLocalBudgetFixtures, deleteLocalFinancialFixtures } from "../helpers/local-cleanup";
import { cleanupLocalProfessionalRows } from "../helpers/professional-cleanup";
import { executeFinancialCommand } from "../../src/modules/finance/commands";
import { fetchFinancialReportSnapshot } from "../../src/modules/reports/snapshot";

const PROJECT_ID = "construlink-local-20260928-a83d";

function localInsertRecognitionEvents(workId: string, ownerId: string, operationItemId: string, occurredOn: string) {
  const root = process.cwd();
  const config = readFileSync(resolve(root, "supabase/config.toml"), "utf8");
  const ids = [workId, ownerId, operationItemId];
  if (!config.includes(`project_id = "${PROJECT_ID}"`) || ids.some((id) => !/^[0-9a-f-]{36}$/i.test(id))
      || !/^\d{4}-\d{2}-\d{2}$/.test(occurredOn)) {
    throw new Error("Refusing report fixture outside isolated local Supabase.");
  }
  const sql = `with inserted as (
    insert into public.finance_events (work_id,actor_id,type,occurred_on,reason,idempotency_key,command_version)
    select '${workId}'::uuid,'${ownerId}'::uuid,'recognize','${occurredOn}'::date,'Relatório fixture',gen_random_uuid(),1
    from generate_series(1,1501)
    returning id,work_id,occurred_on
  )
  insert into public.recognition_effects(work_id,finance_event_id,operation_item_id,quantity_delta,amount_delta_cents,occurred_on)
  select event.work_id,event.id,'${operationItemId}'::uuid,0.000001,1,event.occurred_on from inserted as event;`;
  execFileSync(process.execPath, [resolve(root, "node_modules/supabase/dist/supabase.js"), "db", "query", sql,
    "--local", "--workdir", root, "--output-format", "json"], {
    cwd: root, encoding: "utf8", windowsHide: true, stdio: ["ignore", "pipe", "pipe"],
  });
}

function today() {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", {
    timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date()).map(({ type, value }) => [type, value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

describe("financial report statement snapshot", () => {
  let scenario: Scenario | undefined;

  afterEach(async () => {
    if (!scenario) return;
    cleanupLocalProfessionalRows(scenario.workA);
    deleteLocalFinancialFixtures([scenario.workA]);
    deleteLocalBudgetFixtures([scenario.workA]);
    await scenario.cleanup();
    scenario = undefined;
  });

  it("returns more than 1,000 events, exact SQL cents, filtered dimensions, payables and party totals without payment double-counting", async () => {
    scenario = await createScenario();
    const client = scenario.userA.client;
    const date = today();
    const category = await client.from("categories").insert({ work_id: scenario.workA, name: `Categoria relatório ${randomUUID()}` }).select("id").single();
    if (category.error) throw category.error;
    const scope = await client.from("scope_items").insert({
      work_id: scenario.workA, name: "Item sem etapa ou ambiente", item_type: "material", category_id: category.data.id, unit: "un",
    }).select("id").single();
    if (scope.error) throw scope.error;
    const account = await client.from("financial_accounts").insert({ work_id: scenario.workA, name: `Conta relatório ${randomUUID()}`, account_type: "checking" }).select("id").single();
    if (account.error) throw account.error;
    const supplier = await client.from("counterparties").insert({ work_id: scenario.workA, name: `Fornecedor relatório ${randomUUID()}` }).select("id").single();
    if (supplier.error) throw supplier.error;
    const professionalName = `Profissional relatório ${randomUUID()}`;
    const professionalScope = await client.from("scope_items").insert({
      work_id: scenario.workA, name: "Serviço profissional", item_type: "labor", cost_domain: "construction",
      category_id: category.data.id, unit: "un",
    }).select("id").single();
    if (professionalScope.error) throw professionalScope.error;
    const professional = await client.rpc("save_professional_contract", {
      p_work_id: scenario.workA, p_counterparty_id: null, p_professional_name: professionalName,
      p_specialty: "Pedreiro", p_phone: null, p_email: null, p_profile_notes: null, p_contract_id: null,
      p_expected_version: null, p_valid_from: date, p_valid_until: null,
      p_payment_terms: "Vencimento definido em cada medição", p_reason: "Cadastro de relatório",
      p_lines: [{ scopeItemId: professionalScope.data.id, pricingMode: "unit", quantity: "1", unitPrice: "1" }],
    });
    if (professional.error) throw professional.error;
    const professionalId = String(professional.data.counterpartyId);

    const expense = await executeFinancialCommand(client, scenario.workA, randomUUID(), {
      version: 1, type: "record_expense", occurredOn: date, counterpartyId: supplier.data.id,
      description: "Despesa de teste para relatório", totalAmountCents: "1000",
      items: [{ scopeItemId: scope.data.id, quantity: "1", unitPrice: "10", recognizedQuantity: "1" }],
      installments: [{ dueOn: date, amount: "1000" }],
    });
    if (expense.type !== "record_expense") throw new Error("record_expense returned an unexpected result");
    const operationItem = await client.from("operation_items").select("id").eq("work_id", scenario.workA).eq("operation_id", expense.operationId).single();
    if (operationItem.error) throw operationItem.error;
    localInsertRecognitionEvents(scenario.workA, scenario.userA.id, operationItem.data.id, date);

    await executeFinancialCommand(client, scenario.workA, randomUUID(), {
      version: 1, type: "fund", occurredOn: date, accountId: account.data.id,
      amount: "250", sourceName: "Aporte do teste", sourceType: "own",
    });
    const beforePayment = await fetchFinancialReportSnapshot(client, scenario.workA);
    expect(beforePayment.summary.cashBalanceCents).toBe("250");
    const installment = await client.from("installments").select("id").eq("work_id", scenario.workA).eq("obligation_id", expense.obligationId).single();
    if (installment.error) throw installment.error;
    await executeFinancialCommand(client, scenario.workA, randomUUID(), {
      version: 1, type: "pay", occurredOn: date, sourceKind: "cash", accountId: account.data.id,
      counterpartyId: supplier.data.id, amount: "250", allocations: [{ installmentId: installment.data.id, amount: "250" }],
    });

    const report = await fetchFinancialReportSnapshot(client, scenario.workA, {
      from: date, to: date, categoryId: category.data.id,
    });
    expect(report.templateVersion).toBe("1");
    expect(report.summary.recognized.construction).toBe("2501");
    expect(report.summary.recognized.construction).toBe(beforePayment.summary.recognized.construction);
    expect(report.summary.paidCents).toBe("250");
    expect(report.summary.cashBalanceCents).toBe("0");
    expect(report.events).toHaveLength(1503);
    expect(report.events.length).toBeGreaterThan(1000);
    expect(report.eventsTruncated).toBe(false);

    const allEvents = await fetchFinancialReportSnapshot(client, scenario.workA, { from: date, to: date });
    expect(allEvents.events.some(({ type }) => type === "fund")).toBe(true);
    expect(allEvents.events.length).toBeGreaterThan(report.events.length);
    expect(report.costDimensions.stages).toEqual([{ id: null, name: "Sem etapa", recognizedCents: "2501" }]);
    expect(report.costDimensions.environments).toEqual([{ id: null, name: "Sem ambiente", recognizedCents: "2501" }]);
    expect(report.payables).toMatchObject({ count: 1, openCents: "750", remainingCents: "750", rows: [{ status: "open", settledCents: "250" }] });
    expect(report.suppliers.rows.find(({ counterpartyId }) => counterpartyId === supplier.data.id)).toMatchObject({
      recognizedCents: "2501", paidCents: "250", cashCents: "-250", payableCents: "750",
    });
    expect(report.professionals.rows.find(({ counterpartyId }) => counterpartyId === professionalId)).toMatchObject({ specialty: "Pedreiro" });

    let offset = 0;
    let recognizedFromSql = BigInt(0);
    let effectRows = 0;
    while (true) {
      const { data, error } = await client.from("recognition_effects").select("amount_delta_cents")
        .eq("work_id", scenario.workA).range(offset, offset + 999);
      if (error) throw error;
      for (const row of data ?? []) recognizedFromSql += BigInt(String(row.amount_delta_cents));
      effectRows += data?.length ?? 0;
      if ((data?.length ?? 0) < 1000) break;
      offset += 1000;
    }
    expect(effectRows).toBe(1502);
    expect(recognizedFromSql.toString()).toBe(report.summary.recognized.construction);

    const tomorrow = new Date(`${date}T12:00:00Z`);
    tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
    const outsideCivilDay = tomorrow.toISOString().slice(0, 10);
    const emptyWindow = await fetchFinancialReportSnapshot(client, scenario.workA, { from: outsideCivilDay, to: outsideCivilDay });
    expect(emptyWindow.events).toEqual([]);
    expect(emptyWindow.costDimensions.stages).toEqual([]);
    const foreign = await (scenario.userB.client as unknown as { rpc(name: string, args: Record<string, unknown>): Promise<{ error: { code?: string } | null }> })
      .rpc("financial_report_snapshot", { p_work_id: scenario.workA });
    expect(foreign.error?.code).toBe("42501");
  });

  it("keeps operation-level payables whole across dimension filters and derives paid and cash from their ledgers", async () => {
    scenario = await createScenario();
    const client = scenario.userA.client;
    const date = today();
    const categories = await client.from("categories").insert([
      { work_id: scenario.workA, name: `Dimensão A ${randomUUID()}` },
      { work_id: scenario.workA, name: `Dimensão B ${randomUUID()}` },
    ]).select("id,name");
    if (categories.error) throw categories.error;
    expect(categories.data).toHaveLength(2);
    const scopes = await client.from("scope_items").insert(categories.data.map((category) => ({
      work_id: scenario!.workA, name: `Item ${category.name}`, item_type: "material",
      cost_domain: "construction", category_id: category.id, unit: "un",
    }))).select("id,category_id");
    if (scopes.error) throw scopes.error;
    const account = await client.from("financial_accounts")
      .insert({ work_id: scenario.workA, name: `Conta de relatório ${randomUUID()}`, account_type: "checking" }).select("id").single();
    if (account.error) throw account.error;
    const supplier = await client.from("counterparties")
      .insert({ work_id: scenario.workA, name: `Fornecedor de relatório ${randomUUID()}` }).select("id").single();
    if (supplier.error) throw supplier.error;
    const funding = await executeFinancialCommand(client, scenario.workA, randomUUID(), {
      version: 1, type: "fund", occurredOn: date, accountId: account.data.id,
      amount: "1000", sourceName: "Aporte da fixture", sourceType: "own",
    });
    expect(funding.type).toBe("fund");

    const commitment = await executeFinancialCommand(client, scenario.workA, randomUUID(), {
      version: 1, type: "confirm_commitment", occurredOn: date, counterpartyId: supplier.data.id,
      items: scopes.data.map((scope) => ({ scopeItemId: scope.id, quantity: "1", unitPrice: "10" })),
    });
    if (commitment.type !== "confirm_commitment") throw new Error("Unexpected commitment result.");
    const obligation = await executeFinancialCommand(client, scenario.workA, randomUUID(), {
      version: 1, type: "create_obligation", occurredOn: date, operationId: commitment.operationId,
      expectedVersion: 2, counterpartyId: supplier.data.id,
      installments: [{ dueOn: date, amount: "2000" }],
    });
    if (obligation.type !== "create_obligation") throw new Error("Unexpected obligation result.");
    const operationItems = await client.from("operation_items").select("id,scope_item_id")
      .eq("work_id", scenario.workA).eq("operation_id", commitment.operationId);
    if (operationItems.error) throw operationItems.error;
    const recognition = await executeFinancialCommand(client, scenario.workA, randomUUID(), {
      version: 1, type: "recognize", occurredOn: date, operationId: commitment.operationId,
      expectedVersion: 3,
      items: scopes.data.map((scope) => {
        const item = operationItems.data.find((candidate) => candidate.scope_item_id === scope.id);
        if (!item) throw new Error("The committed operation item was not found.");
        return { operationItemId: item.id, quantity: "0.5" };
      }),
    });
    if (recognition.type !== "recognize") throw new Error("Unexpected recognition result.");
    const installment = await client.from("installments").select("id")
      .eq("work_id", scenario.workA).eq("obligation_id", obligation.obligationId).single();
    if (installment.error) throw installment.error;

    const advance = await executeFinancialCommand(client, scenario.workA, randomUUID(), {
      version: 1, type: "advance", occurredOn: date, accountId: account.data.id,
      counterpartyId: supplier.data.id, amount: "200", reason: "Adiantamento aplicado à obrigação",
    });
    if (advance.type !== "advance") throw new Error("Unexpected advance result.");
    const credit = await executeFinancialCommand(client, scenario.workA, randomUUID(), {
      version: 1, type: "apply_credit", occurredOn: date, creditEffectId: advance.creditEffectId,
      allocations: [{ installmentId: installment.data.id, amount: "200" }],
    });
    expect(credit.type).toBe("apply_credit");

    const afterCreditAll = await fetchFinancialReportSnapshot(client, scenario.workA, { from: date, to: date });
    expect(afterCreditAll.payables.openCents).toBe("1800");
    expect(afterCreditAll.suppliers).toMatchObject({ paidCents: "0", cashCents: "-200" });
    expect(afterCreditAll.events.find(({ eventId }) => eventId === advance.eventId))
      .toMatchObject({ type: "advance", paidCents: "0", cashCents: "-200" });
    const afterCredit = await fetchFinancialReportSnapshot(client, scenario.workA, {
      from: date, to: date, categoryId: categories.data[0]!.id,
    });
    expect(afterCredit.payables).toMatchObject({ count: 1, openCents: "1800", settledCents: "200", rows: [{ settledCents: "200", remainingCents: "1800" }] });
    expect(afterCredit.suppliers).toMatchObject({ paidCents: "0", cashCents: "-200" });
    expect(afterCredit.dimensionFiltersApplied).toEqual({
      events: true, recognizedCostsAndCommitments: true,
      eventCommitmentAndRecognition: true, eventPaidAndCash: false,
      payables: false, supplierPaidAndCash: false,
    });

    const refundableAdvance = await executeFinancialCommand(client, scenario.workA, randomUUID(), {
      version: 1, type: "advance", occurredOn: date, accountId: account.data.id,
      counterpartyId: supplier.data.id, amount: "100", reason: "Adiantamento devolvido pelo fornecedor",
    });
    if (refundableAdvance.type !== "advance") throw new Error("Unexpected refundable advance result.");
    const refund = await executeFinancialCommand(client, scenario.workA, randomUUID(), {
      version: 1, type: "refund", occurredOn: date, accountId: account.data.id,
      creditEffectId: refundableAdvance.creditEffectId, amountCents: "100", reason: "Devolução do adiantamento",
    });
    if (refund.type !== "refund") throw new Error("Unexpected refund result.");
    const afterRefund = await fetchFinancialReportSnapshot(client, scenario.workA, { from: date, to: date });
    expect(afterRefund.suppliers).toMatchObject({ paidCents: "0", cashCents: "-200" });
    expect(afterRefund.events.find(({ eventId }) => eventId === refundableAdvance.eventId))
      .toMatchObject({ type: "advance", paidCents: "0", cashCents: "-100" });
    expect(afterRefund.events.find(({ eventId }) => eventId === refund.eventId))
      .toMatchObject({ type: "refund", paidCents: "0", cashCents: "100" });
    const refundReversal = await executeFinancialCommand(client, scenario.workA, randomUUID(), {
      version: 1, type: "reverse", occurredOn: date, sourceEventId: refund.eventId,
      paymentId: refund.paymentId, amountCents: "100", allocations: [], reason: "Estorno do reembolso de teste",
    });
    if (refundReversal.type !== "reverse") throw new Error("Unexpected refund reversal result.");
    const afterRefundReversal = await fetchFinancialReportSnapshot(client, scenario.workA, { from: date, to: date });
    expect(afterRefundReversal.suppliers).toMatchObject({ paidCents: "0", cashCents: "-300" });
    expect(afterRefundReversal.events.find(({ eventId }) => eventId === refundReversal.eventId))
      .toMatchObject({ type: "reverse", paidCents: "0", cashCents: "-100" });

    const payment = await executeFinancialCommand(client, scenario.workA, randomUUID(), {
      version: 1, type: "pay", occurredOn: date, sourceKind: "cash", accountId: account.data.id,
      counterpartyId: supplier.data.id, amount: "500",
      allocations: [{ installmentId: installment.data.id, amount: "500" }],
    });
    if (payment.type !== "pay") throw new Error("Unexpected payment result.");
    const afterPayment = await fetchFinancialReportSnapshot(client, scenario.workA, { from: date, to: date });
    expect(afterPayment.suppliers.paidCents).toBe("500");
    const reversal = await executeFinancialCommand(client, scenario.workA, randomUUID(), {
      version: 1, type: "reverse", occurredOn: date, sourceEventId: payment.eventId,
      paymentId: payment.paymentId, amountCents: "200",
      allocations: [{ installmentId: installment.data.id, amountCents: "200" }],
      reason: "Estorno parcial de pagamento",
    });
    expect(reversal.type).toBe("reverse");

    const [reportA, reportB] = await Promise.all(categories.data.map((category) =>
      fetchFinancialReportSnapshot(client, scenario!.workA, {
        from: date, to: date, counterpartyId: supplier.data.id, categoryId: category.id,
      })));
    const activity = await client.rpc("financial_activity", {
      p_work_id: scenario.workA, p_from: date, p_to: date,
      p_counterparty_id: supplier.data.id, p_limit: 100, p_offset: 0,
    });
    if (activity.error) throw activity.error;
    const activityEvents = Array.isArray(activity.data)
      ? activity.data as unknown as Array<{ eventId: string; type: string; paidCents: string; cashCents: string }>
      : [];
    expect(activityEvents.find(({ eventId }) => eventId === advance.eventId))
      .toMatchObject({ type: "advance", paidCents: "0", cashCents: "-200" });
    expect(activityEvents.find(({ eventId }) => eventId === refund.eventId))
      .toMatchObject({ type: "refund", paidCents: "0", cashCents: "100" });
    expect(activityEvents.find(({ eventId }) => eventId === refundReversal.eventId))
      .toMatchObject({ type: "reverse", paidCents: "0", cashCents: "-100" });
    expect(activityEvents.find(({ eventId }) => eventId === reversal.eventId))
      .toMatchObject({ type: "reverse", paidCents: "-200", cashCents: "200" });
    for (const report of [reportA, reportB]) {
      expect(report.payables).toMatchObject({
        count: 1, openCents: "1500", settledCents: "500",
        rows: [{ settledCents: "500", remainingCents: "1500" }],
      });
      expect(report.suppliers).toMatchObject({ count: 1, paidCents: "300", cashCents: "-600", payableCents: "1500" });
      expect(report.suppliers.rows).toHaveLength(1);
      expect(report.dimensionFiltersApplied).toEqual({
        events: true, recognizedCostsAndCommitments: true,
        eventCommitmentAndRecognition: true, eventPaidAndCash: false,
        payables: false, supplierPaidAndCash: false,
      });
    }
    expect(reportA.suppliers.commitmentCents).toBe("1000");
    expect(reportB.suppliers.commitmentCents).toBe("1000");
    for (const report of [reportA, reportB]) {
      expect(report.events.find(({ eventId }) => eventId === commitment.eventId))
        .toMatchObject({ commitmentCents: "1000", recognizedCents: "0" });
      expect(report.events.find(({ eventId }) => eventId === obligation.eventId))
        .toMatchObject({ type: "create_obligation", counterparty: expect.any(String), commitmentCents: "0", recognizedCents: "0" });
      expect(report.events.find(({ eventId }) => eventId === recognition.eventId))
        .toMatchObject({ recognizedCents: "500" });
    }
    for (const report of [reportA, reportB]) {
      expect(report.events.find(({ eventId }) => eventId === reversal.eventId))
        .toMatchObject({ type: "reverse", paidCents: "-200", cashCents: "200" });
    }
  });

  it("keeps accepted and rejected supplier-credit decisions in counterparty and dimension filtered event history", async () => {
    scenario = await createScenario();
    const client = scenario.userA.client;
    const date = today();
    const categories = await client.from("categories").insert([
      { work_id: scenario.workA, name: `Crédito categoria A ${randomUUID()}` },
      { work_id: scenario.workA, name: `Crédito categoria B ${randomUUID()}` },
    ]).select("id");
    if (categories.error) throw categories.error;
    const scopes = await client.from("scope_items").insert(categories.data.map((category) => ({
      work_id: scenario!.workA, name: `Item ${randomUUID()}`, item_type: "material",
      cost_domain: "construction", category_id: category.id, unit: "un",
    }))).select("id,category_id");
    if (scopes.error) throw scopes.error;
    const account = await client.from("financial_accounts").insert({
      work_id: scenario.workA, name: `Conta crédito ${randomUUID()}`, account_type: "checking",
    }).select("id").single();
    if (account.error) throw account.error;
    const supplier = await client.from("counterparties").insert({
      work_id: scenario.workA, name: `Fornecedor crédito ${randomUUID()}`,
    }).select("id,name").single();
    if (supplier.error) throw supplier.error;
    const funding = await executeFinancialCommand(client, scenario.workA, randomUUID(), {
      version: 1, type: "fund", occurredOn: date, accountId: account.data.id,
      amount: "3000", sourceName: "Aporte para devolução", sourceType: "own",
    });
    expect(funding.type).toBe("fund");

    const commitment = await executeFinancialCommand(client, scenario.workA, randomUUID(), {
      version: 1, type: "confirm_commitment", occurredOn: date, counterpartyId: supplier.data.id,
      items: scopes.data.map((scope) => ({ scopeItemId: scope.id, quantity: "1", unitPrice: "10" })),
    });
    if (commitment.type !== "confirm_commitment") throw new Error("Unexpected commitment result.");
    const obligation = await executeFinancialCommand(client, scenario.workA, randomUUID(), {
      version: 1, type: "create_obligation", occurredOn: date, operationId: commitment.operationId,
      expectedVersion: 2, counterpartyId: supplier.data.id, installments: [{ dueOn: date, amount: "2000" }],
    });
    if (obligation.type !== "create_obligation") throw new Error("Unexpected obligation result.");
    const recognition = await executeFinancialCommand(client, scenario.workA, randomUUID(), {
      version: 1, type: "recognize", occurredOn: date, operationId: commitment.operationId,
      expectedVersion: 3, items: commitment.operationItemIds.map((operationItemId) => ({ operationItemId, quantity: "1" })),
    });
    expect(recognition.type).toBe("recognize");
    const installment = await client.from("installments").select("id")
      .eq("work_id", scenario.workA).eq("obligation_id", obligation.obligationId).single();
    if (installment.error) throw installment.error;
    const payment = await executeFinancialCommand(client, scenario.workA, randomUUID(), {
      version: 1, type: "pay", occurredOn: date, sourceKind: "cash", accountId: account.data.id,
      counterpartyId: supplier.data.id, amount: "2000", allocations: [{ installmentId: installment.data.id, amount: "2000" }],
    });
    if (payment.type !== "pay") throw new Error("Unexpected payment result.");

    const operationItems = await client.from("operation_items").select("id,scope_item_id")
      .eq("work_id", scenario.workA).eq("operation_id", commitment.operationId);
    if (operationItems.error) throw operationItems.error;
    const returned = await executeFinancialCommand(client, scenario.workA, randomUUID(), {
      version: 1, type: "return", occurredOn: date, operationId: commitment.operationId,
      expectedVersion: 4, reason: "Devolução com crédito sujeito à decisão", creditStatus: "claimed",
      items: scopes.data.map((scope) => {
        const operationItem = operationItems.data.find((candidate) => candidate.scope_item_id === scope.id);
        if (!operationItem) throw new Error("Operation item for credit claim was not found.");
        const amountCents = scope.category_id === categories.data[0]!.id ? "500" : "700";
        const quantity = scope.category_id === categories.data[0]!.id ? "0.5" : "0.7";
        return {
          operationItemId: operationItem.id, quantity, amountCents,
          obligationAdjustments: [], creditAllocations: [{ paymentId: payment.paymentId, amountCents }],
        };
      }),
    });
    if (returned.type !== "return") throw new Error("Unexpected return result.");
    expect(returned.creditClaimIds).toHaveLength(2);
    const accepted = await executeFinancialCommand(client, scenario.workA, randomUUID(), {
      version: 1, type: "adjust", mode: "accept_credit", occurredOn: date,
      claimId: returned.creditClaimIds[0]!, amountCents: "500", reason: "Crédito aceito pelo fornecedor",
    });
    if (accepted.type !== "adjust") throw new Error("Unexpected accepted-credit result.");
    const rejected = await executeFinancialCommand(client, scenario.workA, randomUUID(), {
      version: 1, type: "adjust", mode: "reject_credit", occurredOn: date,
      claimId: returned.creditClaimIds[1]!, amountCents: "700", reason: "Crédito rejeitado pelo fornecedor",
    });
    if (rejected.type !== "adjust") throw new Error("Unexpected rejected-credit result.");

    const reports = await Promise.all(categories.data.map((category) => fetchFinancialReportSnapshot(client, scenario!.workA, {
      from: date, to: date, counterpartyId: supplier.data.id, categoryId: category.id,
    })));
    for (const report of reports) {
      expect(report.events.find(({ eventId }) => eventId === accepted.eventId))
        .toMatchObject({ type: "adjust", counterparty: supplier.data.name, commitmentCents: "0", recognizedCents: "0" });
      expect(report.events.find(({ eventId }) => eventId === rejected.eventId))
        .toMatchObject({ type: "adjust", counterparty: supplier.data.name, commitmentCents: "0", recognizedCents: "0" });
    }
  }, 60_000);
});
