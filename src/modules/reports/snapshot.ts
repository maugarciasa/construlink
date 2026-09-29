import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { financialSummarySchema } from "../dashboard/summary";
import type { FinancialActivityRow } from "../finance/activity";
import { financialCostDimensionsSchema } from "./cost-dimensions";
import { reportFiltersSchema } from "./filters";
import type { ReportFilters, ReportDocument } from "./types";

const uuidSchema = z.uuid();
const centsSchema = z.string().regex(/^-?(0|[1-9]\d*)$/);
const dateSchema = z.iso.date();

const reportEventSchema = z.object({
  id: uuidSchema,
  eventId: uuidSchema,
  occurredOn: dateSchema,
  type: z.enum([
    "record_expense", "confirm_commitment", "create_obligation", "recognize", "pay", "advance",
    "apply_credit", "adjust", "cancel", "return", "refund", "reverse", "transfer", "fund",
    "draw_loan", "repay_loan",
  ]),
  description: z.string().min(1).max(1000),
  counterparty: z.string().max(160).nullable(),
  commitmentCents: centsSchema,
  recognizedCents: centsSchema,
  paidCents: centsSchema,
  cashCents: centsSchema,
}).strict();

const payableSchema = z.object({
  installmentId: uuidSchema,
  obligationId: uuidSchema,
  dueOn: dateSchema,
  description: z.string().min(1).max(300),
  counterpartyId: uuidSchema,
  counterparty: z.string().min(1).max(160),
  originalCents: centsSchema,
  adjustedCents: centsSchema,
  settledCents: centsSchema,
  remainingCents: centsSchema,
  status: z.enum(["open", "overdue", "paid"]),
}).strict();

const counterpartySchema = z.object({
  counterpartyId: uuidSchema,
  name: z.string().min(1).max(160),
  specialty: z.string().min(1).max(120).optional(),
  recognizedCents: centsSchema,
  commitmentCents: centsSchema,
  payableCents: centsSchema,
  paidCents: centsSchema,
  cashCents: centsSchema,
}).strict();

const counterpartyTotalsSchema = z.object({
  rows: z.array(counterpartySchema).max(1000),
  count: z.number().int().nonnegative(),
  recognizedCents: centsSchema,
  commitmentCents: centsSchema,
  payableCents: centsSchema,
  paidCents: centsSchema,
  cashCents: centsSchema,
  truncated: z.boolean(),
}).strict();

export const financialReportSnapshotSchema = z.object({
  templateVersion: z.literal("1"),
  generatedAt: z.iso.datetime({ offset: true }),
  work: z.object({ id: uuidSchema, name: z.string().min(1).max(160) }).strict(),
  filters: reportFiltersSchema,
  dimensionFiltersApplied: z.object({
    events: z.literal(true),
    recognizedCostsAndCommitments: z.literal(true),
    eventCommitmentAndRecognition: z.literal(true),
    eventPaidAndCash: z.literal(false),
    payables: z.literal(false),
    supplierPaidAndCash: z.literal(false),
  }).strict(),
  summary: financialSummarySchema,
  costDimensions: financialCostDimensionsSchema,
  events: z.array(reportEventSchema).max(5000),
  eventsTruncated: z.boolean(),
  payables: z.object({
    rows: z.array(payableSchema).max(5000),
    count: z.number().int().nonnegative(),
    remainingCents: centsSchema,
    openCents: centsSchema,
    settledCents: centsSchema,
    truncated: z.boolean(),
  }).strict(),
  suppliers: counterpartyTotalsSchema,
  professionals: counterpartyTotalsSchema,
}).strict();

type ReportSnapshotRpc = {
  rpc(
    name: "financial_report_snapshot",
    args: {
      p_work_id: string;
      p_from: string | null;
      p_to: string | null;
      p_counterparty_id: string | null;
      p_category_id: string | null;
      p_stage_id: string | null;
      p_environment_id: string | null;
    },
  ): Promise<{ data: unknown; error: unknown }>;
};

/** Load every displayed/exported report section from one PostgreSQL statement snapshot. */
export async function fetchFinancialReportSnapshot(
  client: SupabaseClient,
  workId: string,
  rawFilters: ReportFilters = {},
): Promise<ReportDocument> {
  const id = uuidSchema.parse(workId);
  const filters = reportFiltersSchema.parse(rawFilters);
  const rpcClient = client as unknown as ReportSnapshotRpc;
  const { data, error } = await rpcClient.rpc("financial_report_snapshot", {
    p_work_id: id,
    p_from: filters.from ?? null,
    p_to: filters.to ?? null,
    p_counterparty_id: filters.counterpartyId ?? null,
    p_category_id: filters.categoryId ?? null,
    p_stage_id: filters.stageId ?? null,
    p_environment_id: filters.environmentId ?? null,
  });
  if (error) throw error;
  const snapshot = financialReportSnapshotSchema.parse(data);
  return { ...snapshot, events: snapshot.events as FinancialActivityRow[] };
}
