import { dbError, fail, GENERIC_ERROR, type Db, type ServiceResult } from "@/modules/shared/result";
import { workExpectedEndSchema, workInputSchema } from "./work-schema";

export const defaultCategories = [
  { name: "Materiais", kind: "material" },
  { name: "Mão de obra", kind: "labor" },
  { name: "Serviços", kind: "other" },
  { name: "Documentação", kind: "other" },
  { name: "Outros", kind: "other" },
] as const;

export async function createWork(db: Db, ownerId: string, input: unknown): Promise<ServiceResult<{ id: string }>> {
  const parsed = workInputSchema.safeParse(input);
  if (!parsed.success) return fail("Informe o nome da obra");
  const work = await db.from("works").insert({ owner_id: ownerId, name: parsed.data.name }).select("id").single();
  if (work.error) return fail(GENERIC_ERROR);
  const categories = await db.from("categories").insert(
    defaultCategories.map((c, position) => ({ owner_id: ownerId, work_id: work.data.id, name: c.name, kind: c.kind, position })),
  );
  if (categories.error) {
    await db.from("works").delete().eq("id", work.data.id);
    return fail(GENERIC_ERROR);
  }
  return { ok: true, data: { id: work.data.id } };
}

export async function updateWork(db: Db, workId: string, input: unknown): Promise<ServiceResult> {
  const parsed = workInputSchema.safeParse(input);
  if (!parsed.success) return fail("Informe o nome da obra");
  const res = await db.from("works").update({ name: parsed.data.name }).eq("id", workId).select("id");
  if (res.error || res.data.length === 0) return fail(GENERIC_ERROR);
  return { ok: true, data: undefined };
}

export async function updateWorkExpectedEnd(db: Db, workId: string, input: unknown): Promise<ServiceResult> {
  const parsed = workExpectedEndSchema.safeParse(input);
  if (!parsed.success) return fail("Data inválida");
  const res = await db.from("works").update({ expected_end_on: parsed.data.expectedEndOn }).eq("id", workId).select("id");
  if (res.error || res.data.length === 0) return fail(GENERIC_ERROR);
  return { ok: true, data: undefined };
}

async function setStatus(db: Db, workId: string, status: "active" | "archived"): Promise<ServiceResult> {
  const res = await db.from("works").update({ status }).eq("id", workId).select("id");
  if (res.error || res.data.length === 0) return fail(GENERIC_ERROR);
  return { ok: true, data: undefined };
}

export const archiveWork = (db: Db, workId: string) => setStatus(db, workId, "archived");
export const unarchiveWork = (db: Db, workId: string) => setStatus(db, workId, "active");

export async function deleteWork(db: Db, workId: string): Promise<ServiceResult> {
  const expenses = await db.from("expenses").select("id", { count: "exact", head: true }).eq("work_id", workId);
  if (expenses.error) return dbError(expenses.error);
  if ((expenses.count ?? 0) > 0) return fail("A obra tem despesas. Arquive em vez de excluir.");
  const res = await db.from("works").delete().eq("id", workId).select("id");
  if (res.error || res.data.length === 0) return fail(GENERIC_ERROR);
  return { ok: true, data: undefined };
}
