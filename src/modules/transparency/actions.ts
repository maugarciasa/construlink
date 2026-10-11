"use server";

import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/supabase/server";
import { formText } from "@/lib/form";
import { type ActionState, NOT_SIGNED_IN } from "@/modules/shared/result";
import { createPublicLink, revokePublicLink } from "./service";

/** `id` devolve o token: a tela monta a URL com a origem do navegador. */
export async function createPublicLinkAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await getSession();
  if (!s) return NOT_SIGNED_IN;
  const workId = formText(formData, "workId");
  const result = await createPublicLink(s.db, {
    workId,
    title: formText(formData, "title"),
    showTotals: formText(formData, "showTotals") === "on",
    showCategories: formText(formData, "showCategories") === "on",
    showBudget: formText(formData, "showBudget") === "on",
    showProgress: formText(formData, "showProgress") === "on",
    expiresInDays: Number(formText(formData, "expiresInDays")),
  });
  if (!result.ok) return { error: result.error };
  revalidatePath(`/obras/${workId}`);
  return { success: "Link criado", id: result.data.token };
}

export async function revokePublicLinkAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await getSession();
  if (!s) return NOT_SIGNED_IN;
  const result = await revokePublicLink(s.db, formText(formData, "token"));
  if (!result.ok) return { error: result.error };
  revalidatePath(`/obras/${formText(formData, "workId")}`);
  return { success: "Link desligado" };
}
