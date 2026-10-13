"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSession } from "@/lib/supabase/server";
import { brlToCents, formText } from "@/lib/form";
import { ARCHIVED_WORK_ERROR, isArchivedWork } from "@/modules/works/archived";
import { type ActionState, type Db, NOT_SIGNED_IN } from "@/modules/shared/result";
import { getWorkAccess } from "@/modules/sharing/access";
import { READ_ONLY_ERROR } from "@/modules/sharing/invite";
import { addOffer, chooseOffer, createQuote, deleteQuote, launchChosenOffer } from "./service";

// Cotações são só do dono: acompanhante só lê e lançador nem vê a página.

const optionalNumber = (value: string) => (value.trim() === "" ? null : Number(value));

/** Sessão do dono da obra, ou o erro que a ação devolve. */
async function ownerSession(workId: string): Promise<{ db: Db; userId: string } | ActionState> {
  const s = await getSession();
  if (!s) return NOT_SIGNED_IN;
  const access = await getWorkAccess(s.db, s.userId, workId);
  if (!access || access.role !== "owner") return { error: READ_ONLY_ERROR };
  return s;
}

const done = (workId: string, state: ActionState): ActionState => {
  revalidatePath(`/obras/${workId}`, "layout");
  return state;
};

export async function createQuoteAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const workId = formText(formData, "workId");
  const s = await ownerSession(workId);
  if (!("db" in s)) return s;
  const quantity = formText(formData, "quantity").trim();
  const result = await createQuote(s.db, s.userId, {
    workId,
    item: formText(formData, "item"),
    quantity: quantity === "" ? Number.NaN : Number(quantity),
    unit: formText(formData, "unit"),
  });
  if (!result.ok) return { error: result.error, ...(result.fieldErrors ? { fieldErrors: result.fieldErrors } : {}) };
  return done(workId, { success: "Cotação criada", id: result.data.id });
}

export async function addOfferAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const workId = formText(formData, "workId");
  const s = await ownerSession(workId);
  if (!("db" in s)) return s;
  const result = await addOffer(s.db, s.userId, {
    workId,
    quoteId: formText(formData, "quoteId"),
    supplier: formText(formData, "supplier"),
    totalCents: brlToCents(formText(formData, "total")),
    deliveryDays: optionalNumber(formText(formData, "deliveryDays")),
    note: formText(formData, "note"),
  });
  if (!result.ok) return { error: result.error, ...(result.fieldErrors ? { fieldErrors: result.fieldErrors } : {}) };
  return done(workId, { success: "Proposta adicionada", id: result.data.id });
}

export async function chooseOfferAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const workId = formText(formData, "workId");
  const s = await ownerSession(workId);
  if (!("db" in s)) return s;
  const result = await chooseOffer(s.db, formText(formData, "offerId"));
  if (!result.ok) return { error: result.error, ...(result.fieldErrors ? { fieldErrors: result.fieldErrors } : {}) };
  return done(workId, { success: "Proposta escolhida" });
}

export async function launchChosenOfferAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const workId = formText(formData, "workId");
  const s = await ownerSession(workId);
  if (!("db" in s)) return s;
  if (await isArchivedWork(s.db, workId)) return { error: ARCHIVED_WORK_ERROR };
  const result = await launchChosenOffer(s.db, s.userId, {
    workId,
    quoteId: formText(formData, "quoteId"),
    categoryId: formText(formData, "categoryId"),
    dueOn: formText(formData, "dueOn"),
  });
  if (!result.ok) return { error: result.error, ...(result.fieldErrors ? { fieldErrors: result.fieldErrors } : {}) };
  return done(workId, { success: "Despesa lançada", id: result.data.expenseId });
}

const deleteSchema = z.object({ workId: z.uuid(), id: z.uuid() });

export async function deleteQuoteAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = deleteSchema.safeParse({ workId: formText(formData, "workId"), id: formText(formData, "id") });
  if (!parsed.success) return { error: "Cotação não encontrada" };
  const { workId, id } = parsed.data;
  const s = await ownerSession(workId);
  if (!("db" in s)) return s;
  const result = await deleteQuote(s.db, workId, id);
  if (!result.ok) return { error: result.error, ...(result.fieldErrors ? { fieldErrors: result.fieldErrors } : {}) };
  return done(workId, { success: "Cotação excluída" });
}