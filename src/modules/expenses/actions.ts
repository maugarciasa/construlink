"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/supabase/server";
import { type ActionState, NOT_SIGNED_IN, type ServiceResult } from "@/modules/shared/result";
import { READ_ONLY_ERROR } from "@/modules/sharing/invite";
import { canLaunchExpense, getWorkAccess } from "@/modules/sharing/access";
import { isReadOnlyWork } from "@/modules/sharing/service";
import { brlToCents, formText } from "@/lib/form";
import { expenseFormToInput, paymentFormToInput } from "./form-input";
import { z } from "zod";
import { attachReceipts, countReceipts, deleteExpenseWithReceipts, receiptFilesError, removeReceipt } from "./receipts";
import { normalizeScanMimeType } from "@/modules/assistant/receipt-workflow";
import { ARCHIVED_WORK_ERROR, isArchivedWork } from "@/modules/works/archived";
import { expenseInputSchema, paymentInputSchema, reversePaymentSchema } from "./schema";
import { deleteCategory, findPossibleDuplicate, markExpensePaid, saveBudgetItem, saveCategory, saveExpense } from "./service";
import { registerPayment, reversePayment } from "./payments";
import { validationFailure } from "@/modules/shared/field-errors";

function done(result: ServiceResult<{ id: string } | undefined>, workId: string, success: string): ActionState {
  if (!result.ok) return { error: result.error, ...(result.fieldErrors ? { fieldErrors: result.fieldErrors } : {}) };
  revalidatePath(`/obras/${workId}`, "layout");
  return { success, id: result.data?.id };
}

export async function saveExpenseAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await getSession();
  if (!s) return NOT_SIGNED_IN;
  const input = expenseFormToInput(formData);
  const access = await getWorkAccess(s.db, s.userId, String(input.workId));
  if (!access || !canLaunchExpense(access.role)) return { error: READ_ONLY_ERROR };
  if (!input.id && (await isArchivedWork(s.db, String(input.workId)))) return { error: ARCHIVED_WORK_ERROR };
  const parsed = expenseInputSchema.safeParse(input);
  // Resubmit of an expense that already exists: errors keep its id so the form stays in edit mode and never creates it again.
  const existingId = z.uuid().safeParse(input.id).data;
  if (parsed.success && !parsed.data.id && formText(formData, "confirmDuplicate") !== "1") {
    const duplicate = await findPossibleDuplicate(s.db, {
      workId: parsed.data.workId,
      amountCents: parsed.data.amountCents,
      occurredOn: parsed.data.occurredOn,
      counterparty: parsed.data.counterparty,
    });
    if (duplicate) return { error: "Já existe uma despesa igual neste dia.", duplicate };
  }
  const files = formData.getAll("receipt").filter((file): file is File => file instanceof File && file.size > 0);
  if (files.length) {
    const existing = parsed.success && parsed.data.id && !parsed.data.creationKey ? await countReceipts(s.db, parsed.data.id) : 0;
    const filesError = receiptFilesError(files.map((file) => file.size), existing);
    if (filesError) return { error: filesError, id: existingId };
  }
  const saved = await saveExpense(s.db, access.ownerId, input);
  if (!saved.ok) return { error: saved.error, id: existingId, ...(saved.fieldErrors ? { fieldErrors: saved.fieldErrors } : {}) };
  if (files.length) {
    const batch = await Promise.all(
      files.map(async (file) => ({ bytes: new Uint8Array(await file.arrayBuffer()), mimeType: normalizeScanMimeType(file.name, file.type) })),
    );
    const attached = await attachReceipts(s.db, access.ownerId, saved.data.id, batch, parsed.success ? parsed.data.creationKey : undefined);
    if (!attached.ok) {
      revalidatePath(`/obras/${String(input.workId)}`, "layout");
      const what = files.length > 1 ? "as fotos não subiram" : "a foto não subiu";
      return { error: `Despesa salva, mas ${what}: ${attached.error}`, id: saved.data.id };
    }
  }
  if (formText(formData, "intent") === "another") {
    revalidatePath(`/obras/${String(input.workId)}`, "layout");
    return { success: "Despesa salva.", again: true, id: saved.data.id };
  }
  return done(saved, String(input.workId), "Despesa salva");
}

const expenseRefSchema = z.object({ workId: z.uuid(), expenseId: z.uuid() });

export async function deleteExpenseAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await getSession();
  if (!s) return NOT_SIGNED_IN;
  const parsed = expenseRefSchema.safeParse({ workId: formText(formData, "workId"), expenseId: formText(formData, "expenseId") });
  if (!parsed.success) return { error: "Despesa inválida." };
  const { workId, expenseId } = parsed.data;
  if (await isReadOnlyWork(s.db, s.userId, workId)) return { error: READ_ONLY_ERROR };
  const result = await deleteExpenseWithReceipts(s.db, expenseId);
  if (!result.ok) return { error: result.error, ...(result.fieldErrors ? { fieldErrors: result.fieldErrors } : {}) };
  // redirect on the server: the revalidated edit page for a deleted expense is a 404
  revalidatePath(`/obras/${workId}`, "layout");
  redirect(`/obras/${workId}/despesas`);
}

const removeReceiptSchema = z.object({ workId: z.uuid(), receiptId: z.uuid() });

export async function removeReceiptAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await getSession();
  if (!s) return NOT_SIGNED_IN;
  const parsed = removeReceiptSchema.safeParse({ workId: formText(formData, "workId"), receiptId: formText(formData, "receiptId") });
  if (!parsed.success) return { error: "Nota inválida." };
  if (await isReadOnlyWork(s.db, s.userId, parsed.data.workId)) return { error: READ_ONLY_ERROR };
  const result = await removeReceipt(s.db, parsed.data.receiptId);
  if (!result.ok) return { error: "Não foi possível remover a nota. Tente de novo." };
  revalidatePath(`/obras/${parsed.data.workId}`, "layout");
  return { success: "Nota removida." };
}

export async function markExpensePaidAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await getSession();
  if (!s) return NOT_SIGNED_IN;
  const parsed = expenseRefSchema.safeParse({ workId: formText(formData, "workId"), expenseId: formText(formData, "expenseId") });
  if (!parsed.success) return { error: "Despesa inválida." };
  if (await isReadOnlyWork(s.db, s.userId, parsed.data.workId)) return { error: READ_ONLY_ERROR };
  const result = await markExpensePaid(s.db, parsed.data.expenseId);
  if (!result.ok) return { error: "Não foi possível marcar como paga. Tente de novo." };
  revalidatePath(`/obras/${parsed.data.workId}`, "layout");
  return { success: "Marcada como paga." };
}

export async function registerPaymentAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await getSession();
  if (!s) return NOT_SIGNED_IN;
  const parsed = paymentInputSchema.safeParse(paymentFormToInput(formData));
  if (!parsed.success) {
    const failure = validationFailure(parsed.error);
    return { error: failure.error, fieldErrors: failure.fieldErrors };
  }
  const { workId } = parsed.data;
  if (await isReadOnlyWork(s.db, s.userId, workId)) return { error: READ_ONLY_ERROR };
  if (await isArchivedWork(s.db, workId)) return { error: ARCHIVED_WORK_ERROR };
  return done(await registerPayment(s.db, parsed.data), workId, "Pagamento registrado.");
}

export async function reversePaymentAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await getSession();
  if (!s) return NOT_SIGNED_IN;
  const parsed = reversePaymentSchema.safeParse({ workId: formText(formData, "workId"), paymentId: formText(formData, "paymentId") });
  if (!parsed.success) return { error: "Pagamento inválido." };
  const { workId, paymentId } = parsed.data;
  if (await isReadOnlyWork(s.db, s.userId, workId)) return { error: READ_ONLY_ERROR };
  if (await isArchivedWork(s.db, workId)) return { error: ARCHIVED_WORK_ERROR };
  return done(await reversePayment(s.db, paymentId), workId, "Pagamento estornado.");
}

export async function saveCategoryAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await getSession();
  if (!s) return NOT_SIGNED_IN;
  const input = {
    id: formText(formData, "id") || undefined,
    workId: formText(formData, "workId"),
    name: formText(formData, "name"),
    kind: formText(formData, "kind"),
  };
  if (await isReadOnlyWork(s.db, s.userId, input.workId)) return { error: READ_ONLY_ERROR };
  return done(await saveCategory(s.db, s.userId, input), input.workId, "Categoria salva");
}

const categoryRefSchema = z.object({ workId: z.uuid(), categoryId: z.uuid() });

export async function deleteCategoryAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await getSession();
  if (!s) return NOT_SIGNED_IN;
  const parsed = categoryRefSchema.safeParse({ workId: formText(formData, "workId"), categoryId: formText(formData, "categoryId") });
  if (!parsed.success) return { error: "Categoria inválida." };
  if (await isReadOnlyWork(s.db, s.userId, parsed.data.workId)) return { error: READ_ONLY_ERROR };
  return done(await deleteCategory(s.db, parsed.data.categoryId), parsed.data.workId, "Categoria excluída");
}

export async function saveBudgetItemAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await getSession();
  if (!s) return NOT_SIGNED_IN;
  const input = {
    workId: formText(formData, "workId"),
    categoryId: formText(formData, "categoryId"),
    // Campo apagado é como a tela mostra "sem orçamento": vale zero.
    plannedCents: formText(formData, "planned").trim() ? brlToCents(formText(formData, "planned")) : 0,
  };
  if (await isReadOnlyWork(s.db, s.userId, input.workId)) return { error: READ_ONLY_ERROR };
  return done(await saveBudgetItem(s.db, s.userId, input), input.workId, "Orçamento salvo");
}