import { createSupabaseServerClient } from "@/lib/supabase/server";
import { usdMicrosToDecimal } from "./config-values";
import { readAssistantConfig } from "./config";
import { AssistantPanel } from "./assistant-panel";

type AvailabilityClient = {
  rpc(name: "assistant_configuration_available", args: Record<string, unknown>): Promise<{
    data: unknown;
    error: { code?: string; message?: string } | null;
  }>;
};

export async function AssistantEntry({ workId }: { workId: string }) {
  const config = readAssistantConfig();
  if (!config) return null;
  const supabase = await createSupabaseServerClient();
  const { data, error } = await (supabase as unknown as AvailabilityClient).rpc("assistant_configuration_available", {
    p_work_id: workId,
    p_env_monthly_budget_usd: usdMicrosToDecimal(config.monthlyBudgetMicrosUsd),
  });
  if (error || data !== true) return null;
  return <AssistantPanel workId={workId} />;
}
