import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { financialCommandResultSchema, financialCommandSchema } from "./schemas";
import type { FinancialCommand, FinancialCommandResult } from "./types";

const uuidSchema = z.uuid();

type FinancialCommandRpc = {
  rpc(
    name: "execute_financial_command",
    args: { p_work_id: string; p_key: string; p_command: FinancialCommand },
  ): Promise<{ data: unknown; error: unknown }>;
};

/** Execute one versioned, idempotent financial command through the database transaction. */
export async function executeFinancialCommand(
  client: SupabaseClient,
  workId: string,
  idempotencyKey: string,
  command: FinancialCommand,
): Promise<FinancialCommandResult> {
  const parsedWorkId = uuidSchema.parse(workId);
  const parsedKey = uuidSchema.parse(idempotencyKey);
  const parsedCommand = financialCommandSchema.parse(command);
  const rpcClient = client as unknown as FinancialCommandRpc;
  const { data, error } = await rpcClient.rpc("execute_financial_command", {
    p_work_id: parsedWorkId,
    p_key: parsedKey,
    p_command: parsedCommand,
  });
  if (error) throw error;
  return financialCommandResultSchema.parse(data);
}
