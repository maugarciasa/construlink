import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.generated";

export type Db = SupabaseClient<Database>;
export type ServiceResult<T = undefined> = { ok: true; data: T } | { ok: false; error: string; fieldErrors?: Record<string, string> };

export const GENERIC_ERROR = "Não foi possível salvar. Tente de novo.";

export const fail = (error: string) => ({ ok: false as const, error });

/** Postgres error code to user message; the server client already logged the raw error. */
export function dbError(error: { code?: string; message: string }, messages: Record<string, string> = {}) {
  return fail(messages[error.code ?? ""] ?? GENERIC_ERROR);
}

export interface ActionState {
  error?: string;
  /** Present only for validation issues, keyed by the schema field. */
  fieldErrors?: Record<string, string>;
  success?: string;
  id?: string;
  duplicate?: { id: string; description: string };
  again?: boolean;
  queued?: boolean;
  /** Set only by NOT_SIGNED_IN: the offline queue stops on it. */
  code?: "signed_out";
}

const SIGNED_OUT_MESSAGE = "Entre novamente para continuar.";
/** What every Server Action returns without a session; the offline queue stops on `code`, never on the text. */
export const NOT_SIGNED_IN: ActionState = { error: SIGNED_OUT_MESSAGE, code: "signed_out" };
