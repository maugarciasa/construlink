"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSession } from "@/lib/supabase/server";
import { formText } from "@/lib/form";
import { ARCHIVED_WORK_ERROR, isArchivedWork } from "@/modules/works/archived";
import { type ActionState, NOT_SIGNED_IN } from "@/modules/shared/result";
import { READ_ONLY_ERROR } from "@/modules/sharing/invite";
import { isReadOnlyWork } from "@/modules/sharing/service";
import { createMeasurement, deleteMeasurement, releaseMeasurement } from "./service";

// Medição é só do dono: acompanhante e lançador caem em isReadOnlyWork.

export async function createMeasurementAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await getSession();
  if (!s) return NOT_SIGNED_IN;
  const workId = formText(formData, "workId");
  if (await isReadOnlyWork(s.db, s.userId, workId)) return { error: READ_ONLY_ERROR };
  const percent = formText(formData, "percentCumulative").trim();
  const result = await createMeasurement(s.db, s.userId, {
    workId,
    agreementId: formText(formData, "agreementId"),
    measuredOn: formText(formData, "measuredOn"),
    percentCumulative: percent === "" ? Number.NaN : Number(percent),
    note: formText(formData, "note"),
  });
  if (!result.ok) return { error: result.error, ...(result.fieldErrors ? { fieldErrors: result.fieldErrors } : {}) };
  revalidatePath(`/obras/${workId}`, "layout");
  return { success: "Medição registrada", id: result.data.id };
}

export async function releaseMeasurementAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await getSession();
  if (!s) return NOT_SIGNED_IN;
  const workId = formText(formData, "workId");
  if (await isReadOnlyWork(s.db, s.userId, workId)) return { error: READ_ONLY_ERROR };
  if (await isArchivedWork(s.db, workId)) return { error: ARCHIVED_WORK_ERROR };
  const result = await releaseMeasurement(s.db, s.userId, {
    workId,
    measurementId: formText(formData, "measurementId"),
    categoryId: formText(formData, "categoryId"),
    dueOn: formText(formData, "dueOn"),
  });
  if (!result.ok) return { error: result.error, ...(result.fieldErrors ? { fieldErrors: result.fieldErrors } : {}) };
  revalidatePath(`/obras/${workId}`, "layout");
  return { success: "Pagamento liberado", id: result.data.expenseId };
}

const deleteMeasurementSchema = z.object({ workId: z.uuid(), id: z.uuid() });

export async function deleteMeasurementAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await getSession();
  if (!s) return NOT_SIGNED_IN;
  const parsed = deleteMeasurementSchema.safeParse({ workId: formText(formData, "workId"), id: formText(formData, "id") });
  if (!parsed.success) return { error: "Medição não encontrada" };
  const { workId, id } = parsed.data;
  if (await isReadOnlyWork(s.db, s.userId, workId)) return { error: READ_ONLY_ERROR };
  const result = await deleteMeasurement(s.db, workId, id);
  if (!result.ok) return { error: result.error, ...(result.fieldErrors ? { fieldErrors: result.fieldErrors } : {}) };
  revalidatePath(`/obras/${workId}`, "layout");
  return { success: "Medição excluída" };
}