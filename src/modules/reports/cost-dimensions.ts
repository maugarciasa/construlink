import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { ReportFilters } from "./types";

const dimensionRowSchema = z.object({
  id: z.uuid().nullable(),
  name: z.string().min(1).max(160),
  recognizedCents: z.string().regex(/^-?(0|[1-9]\d*)$/),
}).strict();

export const financialCostDimensionsSchema = z.object({
  stages: z.array(dimensionRowSchema),
  environments: z.array(dimensionRowSchema),
}).strict();

export type FinancialCostDimensions = z.infer<typeof financialCostDimensionsSchema>;

type CostDimensionRpc = {
  rpc(
    name: "financial_cost_dimensions",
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

export async function fetchFinancialCostDimensions(
  client: SupabaseClient,
  workId: string,
  filters: ReportFilters = {},
): Promise<FinancialCostDimensions> {
  const rpcClient = client as unknown as CostDimensionRpc;
  const { data, error } = await rpcClient.rpc("financial_cost_dimensions", {
    p_work_id: z.uuid().parse(workId),
    p_from: filters.from ?? null,
    p_to: filters.to ?? null,
    p_counterparty_id: filters.counterpartyId ?? null,
    p_category_id: filters.categoryId ?? null,
    p_stage_id: filters.stageId ?? null,
    p_environment_id: filters.environmentId ?? null,
  });
  if (error) throw error;
  return financialCostDimensionsSchema.parse(data);
}
