import { afterEach, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Scenario } from "../helpers/scenario";
import { deleteLocalBudgetFixtures, deleteLocalFinancialFixtures } from "../helpers/local-cleanup";
import { createScenario } from "../helpers/scenario";
import { fetchFinancialSummary } from "../../src/modules/dashboard/summary";
import { executeFinancialCommand } from "../../src/modules/finance/commands";
import {
  purchasingCancellationResultSchema,
  purchasingDeliveryResultSchema,
  purchasingOrderResultSchema,
  purchasingQuoteResultSchema,
} from "../../src/modules/purchasing/schemas";
import { purchasingWorkspaceSchema } from "../../src/modules/purchasing/workspace";

const PROJECT_ID = "construlink-local-20260928-a83d";

function workToday(): string {
  const values = Object.fromEntries(new Intl.DateTimeFormat("en-GB", {
    timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date()).map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

async function callRpc<T>(client: SupabaseClient, name: string, args: Record<string, unknown>): Promise<T> {
  const rpcClient = client as unknown as {
    rpc(rpcName: string, rpcArgs: Record<string, unknown>): Promise<{ data: unknown; error: { code?: string; message: string } | null }>;
  };
  const { data, error } = await rpcClient.rpc(name, args);
  if (error) throw error;
  return data as T;
}

function cleanPurchasingRows(workId: string) {
  const root = process.cwd();
  if (!readFileSync(resolve(root, "supabase/config.toml"), "utf8").includes(`project_id = "${PROJECT_ID}"`)
      || !/^[0-9a-f-]{36}$/i.test(workId)) {
    throw new Error("Refusing purchasing cleanup outside the isolated Construlink local project.");
  }
  const sql = `do $cleanup$
  begin
    alter table public.supplier_delivery_items disable trigger supplier_delivery_items_immutable;
    alter table public.supplier_deliveries disable trigger supplier_deliveries_immutable;
    alter table public.supplier_order_items disable trigger supplier_order_items_immutable;
    alter table public.supplier_orders disable trigger supplier_orders_immutable;
    alter table public.supplier_quote_decisions disable trigger supplier_quote_decisions_immutable;
    alter table public.supplier_quote_items disable trigger supplier_quote_items_immutable;
    alter table public.supplier_quotes disable trigger supplier_quotes_immutable;
    alter table public.purchasing_command_requests disable trigger purchasing_command_requests_immutable;
    delete from public.supplier_delivery_items where work_id = '${workId}'::uuid;
    delete from public.supplier_deliveries where work_id = '${workId}'::uuid;
    delete from public.supplier_order_items where work_id = '${workId}'::uuid;
    delete from public.supplier_orders where work_id = '${workId}'::uuid;
    delete from public.supplier_quote_decisions where work_id = '${workId}'::uuid;
    delete from public.supplier_quote_items where work_id = '${workId}'::uuid;
    delete from public.supplier_quotes where work_id = '${workId}'::uuid;
    delete from public.purchasing_command_requests where work_id = '${workId}'::uuid;
    alter table public.supplier_delivery_items enable trigger supplier_delivery_items_immutable;
    alter table public.supplier_deliveries enable trigger supplier_deliveries_immutable;
    alter table public.supplier_order_items enable trigger supplier_order_items_immutable;
    alter table public.supplier_orders enable trigger supplier_orders_immutable;
    alter table public.supplier_quote_decisions enable trigger supplier_quote_decisions_immutable;
    alter table public.supplier_quote_items enable trigger supplier_quote_items_immutable;
    alter table public.supplier_quotes enable trigger supplier_quotes_immutable;
    alter table public.purchasing_command_requests enable trigger purchasing_command_requests_immutable;
  end;
  $cleanup$;`;
  execFileSync(process.execPath, [
    resolve(root, "node_modules/supabase/dist/supabase.js"), "db", "query", sql,
    "--local", "--workdir", root, "--output-format", "json",
  ], { cwd: root, encoding: "utf8", windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
}

describe("owner-scoped supplier quotes and purchase orders", () => {
  let scenario: Scenario | undefined;

  afterEach(async () => {
    if (scenario) {
      cleanPurchasingRows(scenario.workA);
      deleteLocalFinancialFixtures([scenario.workA]);
      deleteLocalBudgetFixtures([scenario.workA]);
      await scenario.cleanup();
    }
    scenario = undefined;
  });

  it("compares quotes without book effects, then confirms, recognizes one partial delivery, and cancels the unpaid balance once", async () => {
    scenario = await createScenario();
    const client = scenario.userA.client;
    const today = workToday();
    const category = await client.from("categories").insert({ work_id: scenario.workA, name: "Materiais" })
      .select("id").single();
    if (category.error) throw category.error;
    const scope = await client.from("scope_items").insert({
      work_id: scenario.workA, name: "Bloco", item_type: "material", cost_domain: "construction",
      category_id: category.data.id, unit: "un",
    }).select("id").single();
    if (scope.error) throw scope.error;
    const supplier = await client.from("counterparties").insert({ work_id: scenario.workA, name: "Loja A" })
      .select("id").single();
    if (supplier.error) throw supplier.error;

    const eventsBefore = await client.from("finance_events").select("id", { count: "exact", head: true }).eq("work_id", scenario.workA);
    if (eventsBefore.error) throw eventsBefore.error;
    const quotePayload = {
      counterpartyId: supplier.data.id,
      title: "Blocos com frete e desconto",
      quotedOn: today,
      expiresOn: null,
      expectedDeliveryOn: null,
      paymentTerms: "Uma parcela",
      freightCents: "100",
      discountCents: "50",
      items: [{ scopeItemId: scope.data.id, quantity: "2", unitPrice: "10.000000" }],
    };
    const quoteKey = randomUUID();
    const quote = purchasingQuoteResultSchema.parse(await callRpc(client, "create_supplier_quote", {
      p_work_id: scenario.workA, p_key: quoteKey, p_payload: quotePayload,
    }));
    expect(await callRpc(client, "create_supplier_quote", {
      p_work_id: scenario.workA, p_key: quoteKey, p_payload: quotePayload,
    })).toEqual(quote);

    const alternative = purchasingQuoteResultSchema.parse(await callRpc(client, "create_supplier_quote", {
      p_work_id: scenario.workA, p_key: randomUUID(),
      p_payload: { ...quotePayload, title: "Alternativa", freightCents: "0", discountCents: "0", items: [{ ...quotePayload.items[0], unitPrice: "9.500000" }] },
    }));
    const workspaceBeforeDecision = purchasingWorkspaceSchema.parse(await callRpc(client, "get_supplier_purchasing_workspace", {
      p_work_id: scenario.workA,
    }));
    expect(workspaceBeforeDecision.quotes).toHaveLength(2);
    expect(workspaceBeforeDecision.quotes.find(({ id }) => id === alternative.id)?.netCents).toBe("1900");
    const eventsAfterQuotes = await client.from("finance_events").select("id", { count: "exact", head: true }).eq("work_id", scenario.workA);
    expect(eventsAfterQuotes.count).toBe(eventsBefore.count);

    const confirmKey = randomUUID();
    const confirmed = purchasingOrderResultSchema.parse(await callRpc(client, "confirm_supplier_quote", {
      p_work_id: scenario.workA, p_quote_id: quote.id, p_key: confirmKey, p_occurred_on: today,
    }));
    expect(await callRpc(client, "confirm_supplier_quote", {
      p_work_id: scenario.workA, p_quote_id: quote.id, p_key: confirmKey, p_occurred_on: today,
    })).toEqual(confirmed);
    const eventsAfterConfirm = await client.from("finance_events").select("id", { count: "exact", head: true }).eq("work_id", scenario.workA);
    expect(eventsAfterConfirm.count).toBe((eventsBefore.count ?? 0) + 1);

    const payable = await executeFinancialCommand(client, scenario.workA, randomUUID(), {
      version: 1, type: "create_obligation", occurredOn: today, operationId: confirmed.operationId,
      expectedVersion: confirmed.operationVersion, counterpartyId: supplier.data.id,
      installments: [{ dueOn: "2099-01-28", amount: confirmed.confirmedTotalCents }],
    });
    expect(payable.type).toBe("create_obligation");

    const currentWorkspace = purchasingWorkspaceSchema.parse(await callRpc(client, "get_supplier_purchasing_workspace", {
      p_work_id: scenario.workA,
    }));
    const order = currentWorkspace.orders.find(({ id }) => id === confirmed.orderId);
    expect(order?.confirmedTotalCents).toBe("2050");
    const firstOrderItem = order?.items[0];
    if (!firstOrderItem) throw new Error("Confirmed order does not have its quote line.");
    const deliveryKey = randomUUID();
    const deliveryPayload = { occurredOn: today, notes: "Primeira parte recebida", items: [{ orderItemId: firstOrderItem.id, quantity: "1" }] };
    const delivery = purchasingDeliveryResultSchema.parse(await callRpc(client, "record_supplier_delivery", {
      p_work_id: scenario.workA, p_order_id: confirmed.orderId, p_key: deliveryKey, p_payload: deliveryPayload,
    }));
    expect(await callRpc(client, "record_supplier_delivery", {
      p_work_id: scenario.workA, p_order_id: confirmed.orderId, p_key: deliveryKey, p_payload: deliveryPayload,
    })).toEqual(delivery);

    const afterDelivery = await fetchFinancialSummary(client, scenario.workA, today);
    expect(afterDelivery).toMatchObject({
      recognized: { construction: "1025" },
      commitmentOpen: { construction: "1025" },
    });
    const deliveryCount = await client.from("finance_events").select("id", { count: "exact", head: true })
      .eq("work_id", scenario.workA).eq("type", "recognize");
    expect(deliveryCount.count).toBe(1);

    const cancellationKey = randomUUID();
    const cancellationArgs = {
      p_work_id: scenario.workA, p_order_id: confirmed.orderId, p_key: cancellationKey,
      p_occurred_on: today, p_reason: "Fornecedor não entregará o saldo",
    };
    const cancelled = purchasingCancellationResultSchema.parse(await callRpc(client, "cancel_supplier_order_balance", cancellationArgs));
    expect(cancelled.cancelledAmountCents).toBe("1025");
    expect(await callRpc(client, "cancel_supplier_order_balance", cancellationArgs)).toEqual(cancelled);
    const finalSummary = await fetchFinancialSummary(client, scenario.workA, today);
    expect(finalSummary).toMatchObject({
      recognized: { construction: "1025" },
      commitmentOpen: { construction: "0" },
      payableCents: "1025",
    });
  });

  it("serializes two concurrent accept calls so one quote creates one order and commitment", async () => {
    scenario = await createScenario();
    const client = scenario.userA.client;
    const today = workToday();
    const category = await client.from("categories").insert({ work_id: scenario.workA, name: "Materiais" })
      .select("id").single();
    if (category.error) throw category.error;
    const scope = await client.from("scope_items").insert({
      work_id: scenario.workA, name: "Bloco", item_type: "material", cost_domain: "construction",
      category_id: category.data.id, unit: "un",
    }).select("id").single();
    if (scope.error) throw scope.error;
    const supplier = await client.from("counterparties").insert({ work_id: scenario.workA, name: "Loja A" })
      .select("id").single();
    if (supplier.error) throw supplier.error;
    const quote = purchasingQuoteResultSchema.parse(await callRpc(client, "create_supplier_quote", {
      p_work_id: scenario.workA,
      p_key: randomUUID(),
      p_payload: {
        counterpartyId: supplier.data.id,
        title: "Proposta concorrente",
        quotedOn: today,
        expiresOn: null,
        expectedDeliveryOn: null,
        paymentTerms: "Uma parcela",
        freightCents: "0",
        discountCents: "0",
        items: [{ scopeItemId: scope.data.id, quantity: "1", unitPrice: "100.000000" }],
      },
    }));

    const results = await Promise.allSettled([randomUUID(), randomUUID()].map((key) => callRpc(client, "confirm_supplier_quote", {
      p_work_id: scenario!.workA,
      p_quote_id: quote.id,
      p_key: key,
      p_occurred_on: today,
    })));
    const accepted = results.filter((result): result is PromiseFulfilledResult<unknown> => result.status === "fulfilled");
    const rejected = results.filter((result): result is PromiseRejectedResult => result.status === "rejected");
    expect(accepted).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0]?.reason).toMatchObject({ code: "23514" });
    const result = purchasingOrderResultSchema.parse(accepted[0]?.value);

    const workspace = purchasingWorkspaceSchema.parse(await callRpc(client, "get_supplier_purchasing_workspace", {
      p_work_id: scenario.workA,
    }));
    expect(workspace.orders.filter(({ quoteId }) => quoteId === quote.id)).toHaveLength(1);
    expect(workspace.quotes.find(({ id }) => id === quote.id)?.orderId).toBe(result.orderId);
    const commitments = await client.from("finance_events").select("id", { count: "exact", head: true })
      .eq("work_id", scenario.workA).eq("type", "confirm_commitment");
    if (commitments.error) throw commitments.error;
    expect(commitments.count).toBe(1);
  });

  it("denies another owner and anonymous purchasing workspace access", async () => {
    scenario = await createScenario();
    const foreign = await scenario.userB.client.rpc("get_supplier_purchasing_workspace", { p_work_id: scenario.workA });
    const anonymous = await scenario.publicClient.rpc("get_supplier_purchasing_workspace", { p_work_id: scenario.workA });
    expect(foreign.error?.code).toBe("42501");
    expect(anonymous.error?.code).toBe("42501");
  });
});
