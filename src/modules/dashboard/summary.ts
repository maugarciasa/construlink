import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

const centsSchema = z.string().regex(/^-?(0|[1-9]\d*)$/);
const dateSchema = z.iso.date();
const uuidSchema = z.uuid();
const costDomains = ["construction", "land", "documentation", "financing", "other"] as const;

const domainTotalsSchema = z.object({
  construction: centsSchema,
  land: centsSchema,
  documentation: centsSchema,
  financing: centsSchema,
  other: centsSchema,
  total: centsSchema,
}).strict();

export const financialSummarySchema = z.object({
  asOf: dateSchema,
  budgetInitial: domainTotalsSchema.nullable(),
  budgetCurrent: domainTotalsSchema.nullable(),
  recognized: domainTotalsSchema,
  commitmentOpen: domainTotalsSchema,
  paidCents: centsSchema,
  payableCents: centsSchema,
  creditedCents: centsSchema,
  cashBalanceCents: centsSchema,
  loanPrincipalOutstandingCents: centsSchema,
  availableSupplierCreditCents: centsSchema,
  budgetVarianceConstructionCents: centsSchema.nullable(),
  estimatedFinalConstructionCents: centsSchema.nullable(),
  estimatedFinalVarianceConstructionCents: centsSchema.nullable(),
  forecastStatus: z.enum(["complete", "partial", "stale"]),
  forecastAsOf: dateSchema.nullable(),
  monthly: z.array(z.object({
    month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
    recognizedCents: centsSchema,
    paidCents: centsSchema,
  }).strict()).max(12),
  categories: z.array(z.object({ id: uuidSchema, name: z.string().min(1).max(100), recognizedCents: centsSchema }).strict()).max(10),
  upcoming: z.array(z.object({
    installmentId: uuidSchema,
    obligationId: uuidSchema,
    description: z.string().min(1).max(300),
    counterparty: z.string().min(1).max(160),
    obligationType: z.enum(["commercial", "loan_principal", "loan_fee", "other"]),
    dueOn: dateSchema,
    remainingCents: centsSchema,
  }).strict()).max(10),
  recent: z.array(z.object({
    id: uuidSchema,
    type: z.enum([
      "record_expense", "confirm_commitment", "create_obligation", "recognize", "pay", "advance",
      "apply_credit", "adjust", "cancel", "return", "refund", "reverse", "transfer", "fund",
      "draw_loan", "repay_loan",
    ]),
    occurredOn: dateSchema,
    reason: z.string().min(1).max(1000),
  }).strict()).max(8),
  alerts: z.object({
    overdueInstallments: z.number().int().nonnegative(),
    overdueCents: centsSchema,
    next30DaysCents: centsSchema,
    cashShortfallNext30DaysCents: centsSchema,
    constructionOverBudget: z.boolean(),
  }).strict(),
}).strict();

export type FinancialSummary = z.infer<typeof financialSummarySchema>;

type FinancialSummaryRpc = {
  rpc(
    name: "financial_summary",
    args: { p_work_id: string; p_as_of: string | null },
  ): Promise<{ data: unknown; error: unknown }>;
};

/** Read every dashboard metric from one owner-scoped SQL snapshot; money stays serialized as exact cents. */
export async function fetchFinancialSummary(
  client: SupabaseClient,
  workId: string,
  asOf: string | null = null,
): Promise<FinancialSummary> {
  const parsedWorkId = uuidSchema.parse(workId);
  const parsedAsOf = asOf === null ? null : dateSchema.parse(asOf);
  const rpcClient = client as unknown as FinancialSummaryRpc;
  const { data, error } = await rpcClient.rpc("financial_summary", {
    p_work_id: parsedWorkId,
    p_as_of: parsedAsOf,
  });
  if (error) throw error;
  return financialSummarySchema.parse(data);
}

export const financialSummaryDomains = costDomains;
