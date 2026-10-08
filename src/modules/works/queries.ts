import { notFound } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function loadWork(workId: string, client?: Awaited<ReturnType<typeof createSupabaseServerClient>>) {
  const db = client ?? await createSupabaseServerClient();
  const { data: work } = await db.from("works").select("id, name, status").eq("id", workId).maybeSingle();
  if (!work) notFound();
  return { db, work };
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
