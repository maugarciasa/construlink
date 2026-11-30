"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { formText } from "@/lib/form";
import { parseQuantityInput } from "@/modules/expenses/products";
import { ARCHIVED_WORK_ERROR, isArchivedWork } from "@/modules/works/archived";
import { type ActionState } from "@/modules/shared/result";
import { requireWorkRole } from "@/modules/sharing/guard";
import { createItem, deleteItem, registerMove, updateItem } from "./service";

// Estoque é só do dono: acompanhante só lê e lançador nem vê a página.

const formNumber = (value: string) => parseQuantityInput(value);

const done = (workId: string, state: ActionState): ActionState => {
  revalidatePath(`/obras/${workId}`, "layout");
  return state;
};

export async function createItemAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const workId = formText(formData, "workId");
  const s = await requireWorkRole(workId, "owner");
  if (!("db" in s)) return s;
  if (await isArchivedWork(s.db, workId)) return { error: ARCHIVED_WORK_ERROR };
  const minQty = formText(formData, "minQty");
  const result = await createItem(s.db, s.userId, {
    workId,
    name: formText(formData, "name"),
    unit: formText(formData, "unit"),
    minQty: minQty.trim() === "" ? 0 : parseQuantityInput(minQty),
  });
  if (!result.ok) return { error: result.error };
  return done(workId, { success: "Item criado", id: result.data.id });
}

export async function updateItemAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const workId = formText(formData, "workId");
  const s = await requireWorkRole(workId, "owner");
  if (!("db" in s)) return s;
  if (await isArchivedWork(s.db, workId)) return { error: ARCHIVED_WORK_ERROR };
  const itemId = z.uuid().safeParse(formText(formData, "itemId"));
  if (!itemId.success) return { error: "Item não encontrado." };
  const minQty = formText(formData, "minQty");
  const result = await updateItem(s.db, workId, itemId.data, {
    workId,
    name: formText(formData, "name"),
    unit: formText(formData, "unit"),
    minQty: minQty.trim() === "" ? 0 : parseQuantityInput(minQty),
  });
  if (!result.ok) return { error: result.error };
  return done(workId, { success: "Item salvo" });
}

export async function registerMoveAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const workId = formText(formData, "workId");
  const s = await requireWorkRole(workId, "owner");
  if (!("db" in s)) return s;
  if (await isArchivedWork(s.db, workId)) return { error: ARCHIVED_WORK_ERROR };
  const kind = formText(formData, "kind");
  const result = await registerMove(s.db, s.userId, {
    workId,
    itemId: formText(formData, "itemId"),
    kind,
    qty: formNumber(formText(formData, "qty")),
    movedOn: formText(formData, "movedOn"),
    note: formText(formData, "note"),
    expenseId: formText(formData, "expenseId") || null,
  });
  if (!result.ok) return { error: result.error };
  return done(workId, { success: kind === "in" ? "Entrada registrada" : "Saída registrada", id: result.data.id });
}

const deleteSchema = z.object({ workId: z.uuid(), id: z.uuid() });

export async function deleteItemAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = deleteSchema.safeParse({ workId: formText(formData, "workId"), id: formText(formData, "id") });
  if (!parsed.success) return { error: "Item não encontrado." };
  const { workId, id } = parsed.data;
  const s = await requireWorkRole(workId, "owner");
  if (!("db" in s)) return s;
  if (await isArchivedWork(s.db, workId)) return { error: ARCHIVED_WORK_ERROR };
  const result = await deleteItem(s.db, workId, id);
  if (!result.ok) return { error: result.error };
  return done(workId, { success: "Item excluído" });
}
