"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { type ActionState, type ServiceResult } from "@/modules/shared/result";
import { requireWorkRole } from "@/modules/sharing/guard";
import { brlToCents, formText } from "@/lib/form";
import { asLauncherInput, expenseFormToInput, paymentFormToInput } from "./form-input";
import { z } from "zod";
import { attachReceipts, countReceipts, deleteExpenseWithReceipts, receiptFilesError, removeReceipt, sha256Hex } from "./receipts";
import { normalizeScanMimeType } from "@/modules/assistant/receipt-workflow";
import { ARCHIVED_WORK_ERROR, isArchivedWork } from "@/modules/works/archived";
import { expenseInputSchema, paymentInputSchema, reversePaymentSchema } from "./schema";
import { deleteCategory, deleteWorkProduct, findDuplicateReceipt, findPossibleDuplicate, markExpensePaid, mergeWorkProducts, renameWorkProduct, saveBudgetItem, saveCategory, saveExpense } from "./service";
import { registerPayment, reversePayment } from "./payments";
import { validationFailure } from "@/modules/shared/field-errors";

function done(result: ServiceResult<{ id: string } | undefined>, workId: string, success: string): ActionState {
  if (!result.ok) return { error: result.error, ...(result.fieldErrors ? { fieldErrors: result.fieldErrors } : {}) };
  revalidatePath(`/obras/${workId}`, "layout");
  return { success, id: result.data?.id };
}

export async function saveExpenseAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const raw = expenseFormToInput(formData);
  const s = await requireWorkRole(String(raw.workId), "launcher");
  if (!("db" in s)) return s;
  const access = s.access;
  const input = access.role === "launcher" ? asLauncherInput(raw) : raw;
  if (!input.id && (await isArchivedWork(s.db, String(input.workId)))) return { error: ARCHIVED_WORK_ERROR };
  const parsed = expenseInputSchema.safeParse(input);
  // Resubmit of an expense that already exists: errors keep its id so the form stays in edit mode and never creates it again.
  const existingId = z.uuid().safeParse(input.id).data;
  if (!parsed.success) {
    const failure = validationFailure(parsed.error);
    return { error: failure.error, fieldErrors: failure.fieldErrors, id: existingId };
  }
  if (!parsed.data.id && formText(formData, "confirmDuplicate") !== "1") {
    const duplicate = await findPossibleDuplicate(s.db, {
      workId: parsed.data.workId,
      amountCents: parsed.data.amountCents,
      occurredOn: parsed.data.occurredOn,
      counterparty: parsed.data.counterparty,
    });
    if (duplicate) return { error: "Já existe uma despesa igual neste dia.", duplicate };
  }
  const files = formData.getAll("receipt").filter((file): file is File => file instanceof File && file.size > 0);
  let preloadedBatch: { bytes: Uint8Array; mimeType: string }[] = [];
  if (files.length) {
    const existing = parsed.data.id && !parsed.data.creationKey ? await countReceipts(s.db, parsed.data.id) : 0;
    const filesError = receiptFilesError(files.map((file) => file.size), existing);
    if (filesError) return { error: filesError, id: existingId };
    // Lê cada buffer uma única vez em paralelo para checagem de duplicidade e envio final.
    preloadedBatch = await Promise.all(
      files.map(async (file) => ({
        bytes: new Uint8Array(await file.arrayBuffer()),
        mimeType: normalizeScanMimeType(file.name, file.type),
      })),
    );
    if (formText(formData, "confirmDuplicate") !== "1") {
      const duplicateChecks = await Promise.all(
        preloadedBatch.map((entry) => findDuplicateReceipt(s.db, String(input.workId), sha256Hex(entry.bytes), existingId)),
      );
      const duplicateReceipt = duplicateChecks.find(Boolean);
      if (duplicateReceipt) {
        return { error: "Esta foto de nota já foi usada em outra despesa desta obra.", duplicate: duplicateReceipt, id: existingId };
      }
    }
  }
  const saved = await saveExpense(s.db, access.ownerId, input);
  if (!saved.ok) return { error: saved.error, id: existingId, ...(saved.fieldErrors ? { fieldErrors: saved.fieldErrors } : {}) };
  if (preloadedBatch.length) {
    const attached = await attachReceipts(s.db, access.ownerId, saved.data.id, preloadedBatch, parsed.data.creationKey);
    if (!attached.ok) {
      revalidatePath(`/obras/${String(input.workId)}`, "layout");
      const what = preloadedBatch.length > 1 ? "as fotos não subiram" : "a foto não subiu";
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
  const parsed = expenseRefSchema.safeParse({ workId: formText(formData, "workId"), expenseId: formText(formData, "expenseId") });
  if (!parsed.success) return { error: "Despesa inválida." };
  const { workId, expenseId } = parsed.data;
  const s = await requireWorkRole(workId, "owner");
  if (!("db" in s)) return s;
  const result = await deleteExpenseWithReceipts(s.db, expenseId);
  if (!result.ok) return { error: result.error, ...(result.fieldErrors ? { fieldErrors: result.fieldErrors } : {}) };
  // redirect on the server: the revalidated edit page for a deleted expense is a 404
  revalidatePath(`/obras/${workId}`, "layout");
  redirect(`/obras/${workId}/despesas`);
}

const removeReceiptSchema = z.object({ workId: z.uuid(), receiptId: z.uuid() });

export async function removeReceiptAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = removeReceiptSchema.safeParse({ workId: formText(formData, "workId"), receiptId: formText(formData, "receiptId") });
  if (!parsed.success) return { error: "Nota inválida." };
  const s = await requireWorkRole(parsed.data.workId, "owner");
  if (!("db" in s)) return s;
  const result = await removeReceipt(s.db, parsed.data.receiptId);
  if (!result.ok) return { error: "Não foi possível remover a nota. Tente de novo." };
  revalidatePath(`/obras/${parsed.data.workId}`, "layout");
  return { success: "Nota removida." };
}

export async function markExpensePaidAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = expenseRefSchema.safeParse({ workId: formText(formData, "workId"), expenseId: formText(formData, "expenseId") });
  if (!parsed.success) return { error: "Despesa inválida." };
  const s = await requireWorkRole(parsed.data.workId, "owner");
  if (!("db" in s)) return s;
  const result = await markExpensePaid(s.db, parsed.data.expenseId);
  if (!result.ok) return { error: "Não foi possível marcar como paga. Tente de novo." };
  revalidatePath(`/obras/${parsed.data.workId}`, "layout");
  return { success: "Marcada como paga." };
}

export async function undoExpensePaidAction(workId: string, expenseId: string): Promise<ActionState> {
  const parsed = expenseRefSchema.safeParse({ workId, expenseId });
  if (!parsed.success) return { error: "Despesa inválida." };
  const s = await requireWorkRole(parsed.data.workId, "owner");
  if (!("db" in s)) return s;
  const result = await markExpensePaid(s.db, parsed.data.expenseId, false);
  if (!result.ok) return { error: "Não foi possível desfazer. Tente de novo." };
  revalidatePath(`/obras/${parsed.data.workId}`, "layout");
  return { success: "Desfeito: a despesa voltou para A pagar." };
}

export async function registerPaymentAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = paymentInputSchema.safeParse(paymentFormToInput(formData));
  if (!parsed.success) {
    const failure = validationFailure(parsed.error);
    return { error: failure.error, fieldErrors: failure.fieldErrors };
  }
  const { workId } = parsed.data;
  const s = await requireWorkRole(workId, "owner");
  if (!("db" in s)) return s;
  if (await isArchivedWork(s.db, workId)) return { error: ARCHIVED_WORK_ERROR };
  return done(await registerPayment(s.db, parsed.data), workId, "Pagamento registrado.");
}

export async function reversePaymentAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = reversePaymentSchema.safeParse({ workId: formText(formData, "workId"), paymentId: formText(formData, "paymentId") });
  if (!parsed.success) return { error: "Pagamento inválido." };
  const { workId, paymentId } = parsed.data;
  const s = await requireWorkRole(workId, "owner");
  if (!("db" in s)) return s;
  if (await isArchivedWork(s.db, workId)) return { error: ARCHIVED_WORK_ERROR };
  return done(await reversePayment(s.db, paymentId), workId, "Pagamento estornado.");
}

export async function saveCategoryAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const input = {
    id: formText(formData, "id") || undefined,
    workId: formText(formData, "workId"),
    name: formText(formData, "name"),
    kind: formText(formData, "kind"),
  };
  const s = await requireWorkRole(input.workId, "owner");
  if (!("db" in s)) return s;
  if (await isArchivedWork(s.db, input.workId)) return { error: ARCHIVED_WORK_ERROR };
  return done(await saveCategory(s.db, s.userId, input), input.workId, "Categoria salva");
}

const categoryRefSchema = z.object({ workId: z.uuid(), categoryId: z.uuid() });

export async function deleteCategoryAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = categoryRefSchema.safeParse({ workId: formText(formData, "workId"), categoryId: formText(formData, "categoryId") });
  if (!parsed.success) return { error: "Categoria inválida." };
  const s = await requireWorkRole(parsed.data.workId, "owner");
  if (!("db" in s)) return s;
  if (await isArchivedWork(s.db, parsed.data.workId)) return { error: ARCHIVED_WORK_ERROR };
  return done(await deleteCategory(s.db, parsed.data.categoryId), parsed.data.workId, "Categoria excluída");
}

export async function saveBudgetItemAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const input = {
    workId: formText(formData, "workId"),
    categoryId: formText(formData, "categoryId"),
    // Campo apagado é como a tela mostra "sem orçamento": vale zero.
    plannedCents: formText(formData, "planned").trim() ? brlToCents(formText(formData, "planned")) : 0,
  };
  const s = await requireWorkRole(input.workId, "owner");
  if (!("db" in s)) return s;
  if (await isArchivedWork(s.db, input.workId)) return { error: ARCHIVED_WORK_ERROR };
  return done(await saveBudgetItem(s.db, s.userId, input), input.workId, "Orçamento salvo");
}

export async function renameWorkProductAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const workId = formText(formData, "workId");
  const s = await requireWorkRole(workId, "owner");
  if (!("db" in s)) return s;
  if (await isArchivedWork(s.db, workId)) return { error: ARCHIVED_WORK_ERROR };
  return done(
    await renameWorkProduct(s.db, {
      workId,
      productId: formText(formData, "productId"),
      name: formText(formData, "name"),
      defaultUnit: formText(formData, "defaultUnit"),
      defaultCategoryId: formText(formData, "defaultCategoryId") || null,
    }),
    workId,
    "Produto atualizado",
  );
}

export async function mergeWorkProductsAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const workId = formText(formData, "workId");
  const s = await requireWorkRole(workId, "owner");
  if (!("db" in s)) return s;
  if (await isArchivedWork(s.db, workId)) return { error: ARCHIVED_WORK_ERROR };
  return done(
    await mergeWorkProducts(s.db, {
      workId,
      sourceId: formText(formData, "sourceId"),
      targetId: formText(formData, "targetId"),
    }),
    workId,
    "Produtos unificados",
  );
}

export async function deleteWorkProductAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const workId = formText(formData, "workId");
  const s = await requireWorkRole(workId, "owner");
  if (!("db" in s)) return s;
  if (await isArchivedWork(s.db, workId)) return { error: ARCHIVED_WORK_ERROR };
  return done(
    await deleteWorkProduct(s.db, {
      workId,
      productId: formText(formData, "productId"),
    }),
    workId,
    "Produto excluído",
  );
}
