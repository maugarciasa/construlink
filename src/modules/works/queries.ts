import { cache } from "react";
import { notFound } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { WorkRole } from "@/modules/sharing/access";
import type { Db } from "@/modules/shared/result";
import { readAllPages } from "@/modules/shared/pagination";

export type { WorkRole } from "@/modules/sharing/access";

async function loadWork(workId: string, client?: Awaited<ReturnType<typeof createSupabaseServerClient>>) {
  const db = client ?? await createSupabaseServerClient();
  const [{ data: work }, { data: claims }] = await Promise.all([
    db.from("works").select("id, name, status, expected_end_on, owner_id").eq("id", workId).maybeSingle(),
    db.auth.getClaims(),
  ]);
  if (!work) notFound();
  // obra visível que não é do usuário só pode ter vindo de convite (work_members): acompanhar ou lançar.
  // Sequential on purpose: the owner (most visits) pays no member read; RLS shows the owner every member row.
  const sub = claims?.claims.sub;
  let role: WorkRole = "owner";
  if (work.owner_id !== sub) {
    const member = await db.from("work_members").select("role").eq("work_id", work.id).eq("user_id", sub ?? "").maybeSingle();
    role = member.data?.role === "launcher" ? "launcher" : "viewer";
  }
  return { db, work, role };
}

export async function loadWorkData<T>(
  workId: string,
  read: (db: Awaited<ReturnType<typeof createSupabaseServerClient>>) => PromiseLike<T>,
) {
  const db = await createSupabaseServerClient();
  // Both reads use the request's session/RLS; nothing is returned before the work is validated.
  const [loaded, data] = await Promise.all([
    loadWork(workId, db),
    Promise.resolve().then(() => read(db)),
  ]);
  return { ...loaded, data };
}

/** Works and memberships for the private layout and the works list, read once per request. */
export const loadWorkList = cache(async () => {
  const db = await createSupabaseServerClient();
  const [works, memberships] = await Promise.all([
    db.from("works").select("id, name, status, owner_id").order("created_at", { ascending: false }),
    // RLS também mostra ao dono os membros das obras dele: quem usa filtra pelo próprio user_id
    db.from("work_members").select("work_id, role, user_id"),
  ]);
  return { works, memberships };
});

/** Categories of a work in display order; every page that lists them reads through here. */
export const listCategories = (db: Db, workId: string) =>
  db.from("categories").select("id, name, kind").eq("work_id", workId).order("position");

/** Spent per work, aggregated in Postgres (1 row per work) for the works list. */
export async function listWorkSpentTotals(db: Db) {
  const res = await db.rpc("list_work_spent_totals");
  if (res.error || !Array.isArray(res.data)) {
    return { data: null, error: new Error("Não foi possível carregar os totais completos.") };
  }
  return {
    data: res.data.map((row) => ({ work_id: row.work_id, spent_cents: Number(row.spent_cents ?? 0) })),
    error: null,
  };
}

/** Spent per work and month, for the works list; RLS decides which works the user sees. */
export async function listMonthTotals(db: Db) {
  const data = await readAllPages((from, to) => db.from("work_month_totals")
    .select("work_id, spent_cents").order("work_id").order("month").range(from, to));
  return { data, error: data === null ? new Error("Não foi possível carregar os totais completos.") : null };
}

/** Planned and spent per category, in display order, for the budget page. */
export const listCategoryTotals = (db: Db, workId: string) =>
  db.from("work_category_totals").select("category_id, name, spent_cents, planned_cents").eq("work_id", workId).order("position");
