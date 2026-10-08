import { notFound } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type WorkRole = "owner" | "viewer";

export async function loadWork(workId: string, client?: Awaited<ReturnType<typeof createSupabaseServerClient>>) {
  const db = client ?? await createSupabaseServerClient();
  const [{ data: work }, { data: claims }] = await Promise.all([
    db.from("works").select("id, name, status, expected_end_on, owner_id").eq("id", workId).maybeSingle(),
    db.auth.getClaims(),
  ]);
  if (!work) notFound();
  // obra visível que não é do usuário só pode ter vindo de convite (work_members): leitura.
  const role: WorkRole = work.owner_id === claims?.claims.sub ? "owner" : "viewer";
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
