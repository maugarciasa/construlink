"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { ServiceResult } from "@/modules/shared/result";
import { brlToCents, expenseFormToInput, formText } from "./form-input";
import { deleteCategory, deleteExpense, saveBudgetItem, saveCategory, saveExpense } from "./service";

export interface ActionState {
  error?: string;
  success?: string;
  id?: string;
}

async function session() {
  const db = await createSupabaseServerClient();
  const { data } = await db.auth.getUser();
  return data.user ? { db, userId: data.user.id } : undefined;
}

function done(result: ServiceResult<{ id: string } | undefined>, workId: string, success: string): ActionState {
  if (!result.ok) return { error: result.error };
  revalidatePath(`/obras/${workId}`, "layout");
  return { success, id: result.data?.id };
}

const NOT_SIGNED_IN: ActionState = { error: "Entre novamente para continuar." };

export async function saveExpenseAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await session();
  if (!s) return NOT_SIGNED_IN;
  const input = expenseFormToInput(formData);
  return done(await saveExpense(s.db, s.userId, input), String(input.workId), "Despesa salva");
}

export async function deleteExpenseAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await session();
  if (!s) return NOT_SIGNED_IN;
  return done(await deleteExpense(s.db, formText(formData, "expenseId")), formText(formData, "workId"), "Despesa excluída");
}

export async function saveCategoryAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await session();
  if (!s) return NOT_SIGNED_IN;
  const input = {
    id: formText(formData, "id") || undefined,
    workId: formText(formData, "workId"),
    name: formText(formData, "name"),
    kind: formText(formData, "kind"),
  };
  return done(await saveCategory(s.db, s.userId, input), input.workId, "Categoria salva");
}

export async function deleteCategoryAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await session();
  if (!s) return NOT_SIGNED_IN;
  return done(await deleteCategory(s.db, formText(formData, "categoryId")), formText(formData, "workId"), "Categoria excluída");
}

export async function saveBudgetItemAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await session();
  if (!s) return NOT_SIGNED_IN;
  const input = {
    workId: formText(formData, "workId"),
    categoryId: formText(formData, "categoryId"),
    plannedCents: brlToCents(formText(formData, "planned")),
  };
  return done(await saveBudgetItem(s.db, s.userId, input), input.workId, "Orçamento salvo");
}
