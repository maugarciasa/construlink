"use server";

import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/supabase/server";
import { formText } from "@/lib/form";
import { type ActionState, NOT_SIGNED_IN } from "@/modules/shared/result";
import { removeSubscription, savePrefs, saveSubscription } from "./service";

/** `subscription` chega como JSON do PushSubscription.toJSON() do navegador. */
export async function subscribeAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await getSession();
  if (!s) return NOT_SIGNED_IN;
  let input: unknown;
  try { input = JSON.parse(formText(formData, "subscription")); } catch { return { error: "Aparelho não suportado para avisos." }; }
  const result = await saveSubscription(s.db, s.userId, input);
  if (!result.ok) return { error: result.error };
  revalidatePath("/avisos");
  return { success: "Avisos ativados neste aparelho" };
}

export async function unsubscribeAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await getSession();
  if (!s) return NOT_SIGNED_IN;
  const result = await removeSubscription(s.db, formText(formData, "endpoint"));
  if (!result.ok) return { error: result.error };
  revalidatePath("/avisos");
  return { success: "Avisos desativados neste aparelho" };
}

export async function savePrefsAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await getSession();
  if (!s) return NOT_SIGNED_IN;
  const result = await savePrefs(s.db, s.userId, {
    enabled: formText(formData, "enabled") === "on",
    daysBefore: Number(formText(formData, "daysBefore")),
  });
  if (!result.ok) return { error: result.error };
  revalidatePath("/avisos");
  return { success: "Preferências salvas" };
}
