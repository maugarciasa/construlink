"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSession } from "@/lib/supabase/server";
import { formText } from "@/lib/form";
import { type ActionState, type Db, NOT_SIGNED_IN } from "@/modules/shared/result";
import { getWorkAccess } from "@/modules/sharing/access";
import { READ_ONLY_ERROR } from "@/modules/sharing/invite";
import { createItem, deleteItem, registerMove, updateItem } from "./service";

// Estoque é só do dono: acompanhante só lê e lançador nem vê a página.

const formNumber = (value: string) => (value.trim() === "" ? Number.NaN : Number(value));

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

export async function createItemAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const workId = formText(formData, "workId");
  const s = await ownerSession(workId);
  if (!("db" in s)) return s;
  const minQty = formText(formData, "minQty");
  const result = await createItem(s.db, s.userId, {
    workId,
    name: formText(formData, "name"),
    unit: formText(formData, "unit"),
    minQty: minQty.trim() === "" ? 0 : Number(minQty),
  });
  if (!result.ok) return { error: result.error };
  return done(workId, { success: "Item criado", id: result.data.id });
}

export async function updateItemAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const workId = formText(formData, "workId");
  const s = await ownerSession(workId);
  if (!("db" in s)) return s;
  const itemId = z.uuid().safeParse(formText(formData, "itemId"));
  if (!itemId.success) return { error: "Item não encontrado." };
  const minQty = formText(formData, "minQty");
  const result = await updateItem(s.db, workId, itemId.data, {
    workId,
    name: formText(formData, "name"),
    unit: formText(formData, "unit"),
    minQty: minQty.trim() === "" ? 0 : Number(minQty),
  });
  if (!result.ok) return { error: result.error };
  return done(workId, { success: "Item salvo" });
}

export async function registerMoveAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const workId = formText(formData, "workId");
  const s = await ownerSession(workId);
  if (!("db" in s)) return s;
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
  const s = await ownerSession(workId);
  if (!("db" in s)) return s;
  const result = await deleteItem(s.db, workId, id);
  if (!result.ok) return { error: result.error };
  return done(workId, { success: "Item excluído" });
}
