"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { formText } from "@/modules/expenses/form-input";
import type { ActionState } from "@/modules/shared/result";
import { acceptInvite, createInvite, removeMember, revokeInvite } from "./service";

async function session() {
  const db = await createSupabaseServerClient();
  const { data } = await db.auth.getUser();
  return data.user ? { db, userId: data.user.id } : undefined;
}

const NOT_SIGNED_IN: ActionState = { error: "Entre novamente para continuar." };

/** `id` devolve o token: a tela monta a URL com a origem do navegador. */
export async function createInviteAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await session();
  if (!s) return NOT_SIGNED_IN;
  const workId = formText(formData, "workId");
  const result = await createInvite(s.db, workId);
  if (!result.ok) return { error: result.error };
  revalidatePath(`/obras/${workId}`);
  return { success: "Link criado", id: result.data.token };
}

export async function revokeInviteAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await session();
  if (!s) return NOT_SIGNED_IN;
  const result = await revokeInvite(s.db, formText(formData, "token"));
  if (!result.ok) return { error: result.error };
  revalidatePath(`/obras/${formText(formData, "workId")}`);
  return { success: "Link cancelado" };
}

export async function removeMemberAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await session();
  if (!s) return NOT_SIGNED_IN;
  const workId = formText(formData, "workId");
  const result = await removeMember(s.db, workId, formText(formData, "userId"));
  if (!result.ok) return { error: result.error };
  revalidatePath(`/obras/${workId}`);
  return { success: "Acesso removido" };
}

export async function acceptInviteAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await session();
  if (!s) return { error: "Entre na sua conta para aceitar o convite." };
  const result = await acceptInvite(s.db, formText(formData, "token"));
  if (!result.ok) return { error: result.error };
  revalidatePath("/obras", "layout");
  redirect(`/obras/${result.data.workId}?convite=aceito`);
}
