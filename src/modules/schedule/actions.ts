"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { formText } from "@/lib/form";
import { parseQuantityInput } from "@/modules/expenses/products";
import { ARCHIVED_WORK_ERROR, isArchivedWork } from "@/modules/works/archived";
import { type ActionState } from "@/modules/shared/result";
import { requireWorkRole } from "@/modules/sharing/guard";
import { deletePhase, savePhase } from "./service";

export async function savePhaseAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const workId = formText(formData, "workId");
  // só o dono grava fases (acompanhante e lançador caem aqui)
  const s = await requireWorkRole(workId, "owner");
  if (!("db" in s)) return s;
  if (await isArchivedWork(s.db, workId)) return { error: ARCHIVED_WORK_ERROR };
  const percent = formText(formData, "percentDone").trim();
  const result = await savePhase(s.db, s.userId, {
    id: formText(formData, "id") || undefined,
    workId,
    name: formText(formData, "name"),
    plannedStart: formText(formData, "plannedStart"),
    plannedEnd: formText(formData, "plannedEnd"),
    percentDone: percent === "" ? 0 : parseQuantityInput(percent),
  });
  if (!result.ok) return { error: result.error };
  revalidatePath(`/obras/${workId}`, "layout");
  return { success: "Fase salva", id: result.data.id };
}

const deletePhaseSchema = z.object({ workId: z.uuid(), id: z.uuid() });

export async function deletePhaseAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = deletePhaseSchema.safeParse({ workId: formText(formData, "workId"), id: formText(formData, "id") });
  if (!parsed.success) return { error: "Fase não encontrada" };
  const { workId, id } = parsed.data;
  const s = await requireWorkRole(workId, "owner");
  if (!("db" in s)) return s;
  if (await isArchivedWork(s.db, workId)) return { error: ARCHIVED_WORK_ERROR };
  const result = await deletePhase(s.db, workId, id);
  if (!result.ok) return { error: result.error };
  revalidatePath(`/obras/${workId}`, "layout");
  return { success: "Fase excluída" };
}
