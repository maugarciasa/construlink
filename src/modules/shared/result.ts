import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.generated";

export type Db = SupabaseClient<Database>;
export type ServiceResult<T = undefined> = { ok: true; data: T } | { ok: false; error: string };

export const GENERIC_ERROR = "Não foi possível salvar. Tente de novo.";

export const fail = (error: string) => ({ ok: false as const, error });

export function dbError(error: { code?: string; message: string }) {
  if (error.code === "23505") return fail("Categoria já existe");
  if (error.code === "23503") return fail("Categoria tem despesas");
  return fail(GENERIC_ERROR);
}

export interface ActionState {
  error?: string;
  success?: string;
  id?: string;
  duplicate?: { id: string; description: string };
  again?: boolean;
  queued?: boolean;
}
