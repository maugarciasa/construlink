import { notFound } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function loadWork(workId: string) {
  const db = await createSupabaseServerClient();
  const { data: work } = await db.from("works").select("id, name, status, expected_end_on").eq("id", workId).maybeSingle();
  if (!work) notFound();
  return { db, work };
}
