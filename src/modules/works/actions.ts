"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { z } from "zod";
import { formText } from "@/modules/expenses/form-input";
import type { ActionState, ServiceResult } from "@/modules/shared/result";
import { READ_ONLY_ERROR } from "@/modules/sharing/invite";
import { isReadOnlyWork } from "@/modules/sharing/service";
import { archiveWork, createWork, deleteWork, unarchiveWork, updateWork, updateWorkExpectedEnd } from "./service";

async function session() {
  const db = await createSupabaseServerClient();
  const { data } = await db.auth.getUser();
  return data.user ? { db, userId: data.user.id } : undefined;
}

const NOT_SIGNED_IN: ActionState = { error: "Entre novamente para continuar." };

function done(result: ServiceResult<{ id: string } | undefined>, success: string): ActionState {
  if (!result.ok) return { error: result.error };
  revalidatePath("/obras", "layout");
  return { success, id: result.data?.id };
}

export async function createWorkAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await session();
  if (!s) return NOT_SIGNED_IN;
  return done(await createWork(s.db, s.userId, { name: formText(formData, "name") }), "Obra criada");
}

const workIdSchema = z.uuid();
const INVALID_WORK: ActionState = { error: "Obra inválida." };

export async function updateWorkAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await session();
  if (!s) return NOT_SIGNED_IN;
  const workId = workIdSchema.safeParse(formText(formData, "workId")).data;
  if (!workId) return INVALID_WORK;
  if (await isReadOnlyWork(s.db, s.userId, workId)) return { error: READ_ONLY_ERROR };
  return done(await updateWork(s.db, workId, { name: formText(formData, "name") }), "Obra renomeada");
}

export async function updateWorkExpectedEndAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await session();
  if (!s) return NOT_SIGNED_IN;
  const workId = workIdSchema.safeParse(formText(formData, "workId")).data;
  if (!workId) return INVALID_WORK;
  if (await isReadOnlyWork(s.db, s.userId, workId)) return { error: READ_ONLY_ERROR };
  const result = await updateWorkExpectedEnd(s.db, workId, { expectedEndOn: formText(formData, "expectedEndOn") });
  return done(result, "Previsão salva");
}

export async function archiveWorkAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await session();
  if (!s) return NOT_SIGNED_IN;
  const workId = workIdSchema.safeParse(formText(formData, "workId")).data;
  if (!workId) return INVALID_WORK;
  if (await isReadOnlyWork(s.db, s.userId, workId)) return { error: READ_ONLY_ERROR };
  const result = await archiveWork(s.db, workId);
  if (!result.ok) return { error: result.error };
  revalidatePath("/obras", "layout");
  redirect("/obras");
}

export async function unarchiveWorkAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await session();
  if (!s) return NOT_SIGNED_IN;
  const workId = workIdSchema.safeParse(formText(formData, "workId")).data;
  if (!workId) return INVALID_WORK;
  if (await isReadOnlyWork(s.db, s.userId, workId)) return { error: READ_ONLY_ERROR };
  return done(await unarchiveWork(s.db, workId), "Obra reativada");
}

export async function deleteWorkAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await session();
  if (!s) return NOT_SIGNED_IN;
  const workId = workIdSchema.safeParse(formText(formData, "workId")).data;
  if (!workId) return INVALID_WORK;
  if (await isReadOnlyWork(s.db, s.userId, workId)) return { error: READ_ONLY_ERROR };
  const result = await deleteWork(s.db, workId);
  if (!result.ok) return { error: result.error };
  revalidatePath("/obras", "layout");
  redirect("/obras");
}
