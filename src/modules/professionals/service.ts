import { fail, GENERIC_ERROR, type Db, type ServiceResult } from "@/modules/shared/result";
import { groupProfessionals, normalizeName, type LaborExpense, type Professional } from "./group";
import { agreementInputSchema } from "./schema";

const PAGE = 1000;

async function laborExpenses(db: Db, workId: string): Promise<LaborExpense[] | null> {
  const cats = await db.from("categories").select("id").eq("work_id", workId).eq("kind", "labor");
  if (cats.error) return null;
  const ids = (cats.data ?? []).map((c) => c.id);
  if (ids.length === 0) return [];
  const all: LaborExpense[] = [];
  for (let from = 0; ; from += PAGE) {
    const res = await db
      .from("expenses")
      .select("counterparty, amount_cents, paid")
      .eq("work_id", workId)
      .in("category_id", ids)
      .order("id")
      .range(from, from + PAGE - 1);
    if (res.error) return null;
    all.push(...res.data);
    if (res.data.length < PAGE) return all;
  }
}

export async function listProfessionals(db: Db, workId: string): Promise<ServiceResult<Professional[]>> {
  const [expenses, agreements] = await Promise.all([
    laborExpenses(db, workId),
    db.from("professional_agreements").select("id, name, agreed_cents, kind").eq("work_id", workId),
  ]);
  if (!expenses || agreements.error) return fail(GENERIC_ERROR);
  return { ok: true, data: groupProfessionals(expenses, agreements.data) };
}

export async function saveAgreement(db: Db, ownerId: string, input: unknown): Promise<ServiceResult<{ id: string }>> {
  const parsed = agreementInputSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Dados inválidos");
  const { workId, name, kind, agreedCents } = parsed.data;
  const existing = await db.from("professional_agreements").select("id, name").eq("work_id", workId);
  if (existing.error) return fail(GENERIC_ERROR);
  // a unicidade do banco diferencia maiúsculas; aqui evitamos duplicar "Zé" e "zé"
  const match = existing.data.find((a) => normalizeName(a.name) === normalizeName(name));
  const res = match
    ? await db.from("professional_agreements").update({ kind, agreed_cents: agreedCents }).eq("id", match.id).select("id")
    : await db
        .from("professional_agreements")
        .insert({ owner_id: ownerId, work_id: workId, name, kind, agreed_cents: agreedCents })
        .select("id");
  if (res.error || res.data.length === 0) return fail(GENERIC_ERROR);
  return { ok: true, data: { id: res.data[0].id } };
}

export async function deleteAgreement(db: Db, agreementId: string): Promise<ServiceResult> {
  const res = await db.from("professional_agreements").delete().eq("id", agreementId).select("id");
  if (res.error || res.data.length === 0) return fail(GENERIC_ERROR);
  return { ok: true, data: undefined };
}
