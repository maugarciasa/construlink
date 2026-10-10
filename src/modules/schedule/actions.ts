"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSession } from "@/lib/supabase/server";
import { formText } from "@/lib/form";
import { type ActionState, NOT_SIGNED_IN } from "@/modules/shared/result";
import { READ_ONLY_ERROR } from "@/modules/sharing/invite";
import { isReadOnlyWork } from "@/modules/sharing/service";
import { deletePhase, savePhase } from "./service";

export async function savePhaseAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await getSession();
  if (!s) return NOT_SIGNED_IN;
  const workId = formText(formData, "workId");
  // só o dono grava fases (acompanhante e lançador caem aqui)
  if (await isReadOnlyWork(s.db, s.userId, workId)) return { error: READ_ONLY_ERROR };
  const percent = formText(formData, "percentDone").trim();
  const result = await savePhase(s.db, s.userId, {
    workId,
    name: formText(formData, "name"),
    plannedStart: formText(formData, "plannedStart"),
    plannedEnd: formText(formData, "plannedEnd"),
    percentDone: percent === "" ? 0 : Number(percent),
  });
  if (!result.ok) return { error: result.error };
  revalidatePath(`/obras/${workId}`, "layout");
  return { success: "Fase salva", id: result.data.id };
}

const deletePhaseSchema = z.object({ workId: z.uuid(), id: z.uuid() });

export async function deletePhaseAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await getSession();
  if (!s) return NOT_SIGNED_IN;
  const parsed = deletePhaseSchema.safeParse({ workId: formText(formData, "workId"), id: formText(formData, "id") });
  if (!parsed.success) return { error: "Fase não encontrada" };
  const { workId, id } = parsed.data;
  if (await isReadOnlyWork(s.db, s.userId, workId)) return { error: READ_ONLY_ERROR };
  const result = await deletePhase(s.db, workId, id);
  if (!result.ok) return { error: result.error };
  revalidatePath(`/obras/${workId}`, "layout");
  return { success: "Fase excluída" };
}
