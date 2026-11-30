"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { brlToCents, formText } from "@/lib/form";
import { ARCHIVED_WORK_ERROR, isArchivedWork } from "@/modules/works/archived";
import { type ActionState } from "@/modules/shared/result";
import { requireWorkRole } from "@/modules/sharing/guard";
import { deleteAgreement, saveAgreement } from "./service";

export async function saveAgreementAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const workId = formText(formData, "workId");
  const s = await requireWorkRole(workId, "owner");
  if (!("db" in s)) return s;
  if (await isArchivedWork(s.db, workId)) return { error: ARCHIVED_WORK_ERROR };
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
  const parsed = deleteAgreementSchema.safeParse({ workId: formText(formData, "workId"), id: formText(formData, "id") });
  if (!parsed.success) return { error: "Combinado não encontrado" };
  const { workId, id } = parsed.data;
  const s = await requireWorkRole(workId, "owner");
  if (!("db" in s)) return s;
  if (await isArchivedWork(s.db, workId)) return { error: ARCHIVED_WORK_ERROR };
  const result = await deleteAgreement(s.db, id);
  if (!result.ok) return { error: result.error };
  revalidatePath(`/obras/${workId}`, "layout");
  return { success: "Combinado excluído" };
}
