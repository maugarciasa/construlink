import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

const uuid = z.uuid();
const date = z.iso.date();
const cents = z.string().regex(/^(?:0|[1-9]\d*|-[1-9]\d*)$/);

const activityRow = z.object({
  id: uuid,
  eventId: uuid,
  occurredOn: date,
  type: z.enum([
    "record_expense", "confirm_commitment", "create_obligation", "recognize", "pay", "advance",
    "apply_credit", "adjust", "cancel", "return", "refund", "reverse", "transfer", "fund",
    "draw_loan", "repay_loan",
  ]),
  description: z.string().min(1).max(1000),
  counterparty: z.string().max(160).nullable(),
  commitmentCents: cents,
  recognizedCents: cents,
  paidCents: cents,
  cashCents: cents,
}).strict();

export const financialActivitySchema = z.array(activityRow).max(100);
export type FinancialActivityRow = z.infer<typeof activityRow>;

const payableRow = z.object({
  installmentId: uuid,
  obligationId: uuid,
  dueOn: date,
  description: z.string().min(1).max(300),
  counterpartyId: uuid,
  counterparty: z.string().min(1).max(160),
  originalCents: cents,
  adjustedCents: cents,
  settledCents: cents,
  remainingCents: cents,
  status: z.enum(["open", "overdue", "paid"]),
}).strict();

export const financialPayablesSchema = z.array(payableRow).max(100);
export type FinancialPayableRow = z.infer<typeof payableRow>;

export const financialAccountSummarySchema = z.array(z.object({
  id: uuid,
  name: z.string().min(1).max(120),
  accountType: z.enum(["checking", "savings", "cash", "credit_card", "other"]),
  balanceCents: cents,
}).strict()).max(500);
export type FinancialAccountSummary = z.infer<typeof financialAccountSummarySchema>[number];

const optionalUuid = uuid.nullable().optional();
const optionalDate = z.preprocess((val) => (val === "" ? undefined : val), date.optional());
export const financialActivityFiltersSchema = z.object({
  from: optionalDate,
  to: optionalDate,
  counterpartyId: optionalUuid,
  categoryId: optionalUuid,
  stageId: optionalUuid,
  environmentId: optionalUuid,
  status: z.enum(["all", "open", "overdue", "paid"]).default("all"),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).max(100000).default(0),
}).strict().superRefine((filters, context) => {
  if (filters.from && filters.to && filters.from > filters.to) {
    context.addIssue({ code: "custom", path: ["to"], message: "A data final deve ser igual ou posterior à inicial." });
  }
});
export type FinancialActivityFilters = z.infer<typeof financialActivityFiltersSchema>;

type RpcClient = {
  rpc(name: string, args: Record<string, unknown>): Promise<{ data: unknown; error: unknown }>;
};

async function activityRpc(client: SupabaseClient, name: string, args: Record<string, unknown>) {
  const rpcClient = client as unknown as RpcClient;
  const { data, error } = await rpcClient.rpc(name, args);
  if (error) throw error;
  return data;
}

function baseArgs(workId: string, filters: FinancialActivityFilters) {
  return {
    p_work_id: uuid.parse(workId),
    p_from: filters.from ?? null,
    p_to: filters.to ?? null,
    p_counterparty_id: filters.counterpartyId ?? null,
    p_category_id: filters.categoryId ?? null,
    p_stage_id: filters.stageId ?? null,
    p_environment_id: filters.environmentId ?? null,
    p_status: filters.status,
    p_limit: filters.limit,
    p_offset: filters.offset,
  };
}

export async function fetchFinancialPayables(
  client: SupabaseClient,
  workId: string,
  rawFilters: unknown = {},
): Promise<FinancialPayableRow[]> {
  const filters = financialActivityFiltersSchema.parse(rawFilters);
  const data = await activityRpc(client, "financial_payables", baseArgs(workId, filters));
  return financialPayablesSchema.parse(data);
}

export async function fetchFinancialActivity(
  client: SupabaseClient,
  workId: string,
  rawFilters: unknown = {},
): Promise<FinancialActivityRow[]> {
  const filters = financialActivityFiltersSchema.parse(rawFilters);
  const data = await activityRpc(client, "financial_activity", {
    p_work_id: uuid.parse(workId),
    p_from: filters.from ?? null,
    p_to: filters.to ?? null,
    p_counterparty_id: filters.counterpartyId ?? null,
    p_category_id: filters.categoryId ?? null,
    p_stage_id: filters.stageId ?? null,
    p_environment_id: filters.environmentId ?? null,
    p_limit: filters.limit,
    p_offset: filters.offset,
  });
  return financialActivitySchema.parse(data);
}

export async function fetchFinancialAccounts(
  client: SupabaseClient,
  workId: string,
): Promise<FinancialAccountSummary[]> {
  const data = await activityRpc(client, "financial_accounts_summary", { p_work_id: uuid.parse(workId) });
  return financialAccountSummarySchema.parse(data);
}
