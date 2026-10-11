import { fail, GENERIC_ERROR, type Db, type ServiceResult } from "@/modules/shared/result";
import { itemInputSchema, moveInputSchema } from "./schema";

export interface StockRow {
  id: string;
  name: string;
  unit: string;
  minQty: number;
  /** Entradas menos saídas; pode ser negativo. */
  balance: number;
}

const firstIssue = (error: { issues: { message: string }[] }) => error.issues[0]?.message ?? "Dados inválidos";

/** Saldo de cada item pela view (security invoker: a RLS decide quem vê). */
export async function listStock(db: Db, workId: string): Promise<ServiceResult<StockRow[]>> {
  const res = await db.from("work_stock_balance").select("item_id, name, unit, min_qty, balance").eq("work_id", workId).order("name");
  if (res.error) return fail(GENERIC_ERROR);
  return {
    ok: true,
    // colunas de view vêm como anuláveis nos tipos gerados; na prática nunca são
    data: res.data.map((r) => ({
      id: r.item_id ?? "",
      name: r.name ?? "",
      unit: r.unit ?? "",
      minQty: Number(r.min_qty ?? 0),
      balance: Number(r.balance ?? 0),
    })),
  };
}

export async function createItem(db: Db, ownerId: string, input: unknown): Promise<ServiceResult<{ id: string }>> {
  const parsed = itemInputSchema.safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const { workId, name, unit, minQty } = parsed.data;
  const res = await db.from("work_stock_items").insert({ owner_id: ownerId, work_id: workId, name, unit, min_qty: minQty }).select("id").single();
  if (res.error?.code === "23505") return fail("Já existe um item com este nome no estoque.");
  return res.error ? fail(GENERIC_ERROR) : { ok: true, data: { id: res.data.id } };
}

export async function registerMove(db: Db, ownerId: string, input: unknown): Promise<ServiceResult<{ id: string }>> {
  const parsed = moveInputSchema.safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const { workId, itemId, kind, qty, movedOn, note, expenseId } = parsed.data;
  const res = await db
    .from("work_stock_moves")
    .insert({ owner_id: ownerId, work_id: workId, item_id: itemId, kind, qty, moved_on: movedOn, note, expense_id: expenseId ?? null })
    .select("id")
    .single();
  if (res.error?.code === "23503") return fail("Item não encontrado.");
  return res.error ? fail(GENERIC_ERROR) : { ok: true, data: { id: res.data.id } };
}

/** Apaga o item e os movimentos dele (cascade). */
export async function deleteItem(db: Db, workId: string, itemId: string): Promise<ServiceResult> {
  const res = await db.from("work_stock_items").delete().eq("id", itemId).eq("work_id", workId).select("id");
  if (res.error || res.data.length === 0) return fail(GENERIC_ERROR);
  return { ok: true, data: undefined };
}
