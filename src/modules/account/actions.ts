"use server";

import { z } from "zod";
import { createRateLimiter } from "@/lib/rate-limit";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { type ActionState, NOT_SIGNED_IN } from "@/modules/shared/result";
import { deleteAccount } from "./service";

export type DeleteAccountState = ActionState & { deleted?: boolean };

// bcrypt only reads 72 bytes
const passwordSchema = z.string().min(1).max(72);
const deleteLimiter = createRateLimiter({ windowMs: 15 * 60_000, maxRequests: 5 });

export async function deleteAccountAction(_prev: DeleteAccountState, formData: FormData): Promise<DeleteAccountState> {
  const password = passwordSchema.safeParse(formData.get("password"));
  if (!password.success) return { error: "Informe sua senha." };
  const db = await createSupabaseServerClient();
  const { data } = await db.auth.getUser();
  if (!data.user?.email) return NOT_SIGNED_IN;
  if (!deleteLimiter.check(data.user.id).success) return { error: "Muitas tentativas. Espere 15 minutos." };
  const result = await deleteAccount(db, data.user.id, data.user.email, password.data);
  return result.ok ? { deleted: true } : { error: result.error };
}
