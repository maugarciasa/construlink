"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { brlToCents, formText } from "@/modules/expenses/form-input";
import { SIGNED_OUT_MESSAGE } from "@/modules/expenses/offline-draft";
import type { ActionState } from "@/modules/shared/result";
import { READ_ONLY_ERROR } from "@/modules/sharing/invite";
import { isReadOnlyWork } from "@/modules/sharing/service";
import { deleteAgreement, saveAgreement } from "./service";

async function session() {
  const db = await createSupabaseServerClient();
  const { data } = await db.auth.getUser();
  return data.user ? { db, userId: data.user.id } : undefined;
}

export async function saveAgreementAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await session();
  if (!s) return { error: SIGNED_OUT_MESSAGE };
  const workId = formText(formData, "workId");
  if (await isReadOnlyWork(s.db, s.userId, workId)) return { error: READ_ONLY_ERROR };
  const result = await saveAgreement(s.db, s.userId, {
    workId,
    name: formText(formData, "name"),
    kind: formText(formData, "kind"),
    agreedCents: brlToCents(formText(formData, "agreed")),
  });
  if (!result.ok) return { error: result.error };
  revalidatePath(`/obras/${workId}`, "layout");
  return { success: "Combinado salvo", id: result.data.id };
}

const deleteAgreementSchema = z.object({ workId: z.uuid(), id: z.uuid() });

export async function deleteAgreementAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await session();
  if (!s) return { error: SIGNED_OUT_MESSAGE };
  const parsed = deleteAgreementSchema.safeParse({ workId: formText(formData, "workId"), id: formText(formData, "id") });
  if (!parsed.success) return { error: "Combinado não encontrado" };
  const { workId, id } = parsed.data;
  if (await isReadOnlyWork(s.db, s.userId, workId)) return { error: READ_ONLY_ERROR };
  const result = await deleteAgreement(s.db, id);
  if (!result.ok) return { error: result.error };
  revalidatePath(`/obras/${workId}`, "layout");
  return { success: "Combinado excluído" };
}
