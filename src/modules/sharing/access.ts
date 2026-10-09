import { z } from "zod";
import type { Db } from "@/modules/shared/result";

export type WorkRole = "owner" | "viewer" | "launcher";
export interface WorkAccess { role: WorkRole; ownerId: string }

export const canLaunchExpense = (role: WorkRole) => role === "owner" || role === "launcher";
export const canSeeMoney = (role: WorkRole) => role !== "launcher";

/** Papel do usuário na obra, ou null se ela não é visível (RLS). Obra de convidado traz o papel de work_members. */
export async function getWorkAccess(db: Db, userId: string, workId: string): Promise<WorkAccess | null> {
  if (!z.uuid().safeParse(workId).success) return null;
  const work = await db.from("works").select("owner_id").eq("id", workId).maybeSingle();
  if (!work.data) return null;
  if (work.data.owner_id === userId) return { role: "owner", ownerId: work.data.owner_id };
  // work_members: o convidado só enxerga a própria linha (policy work_members_select).
  const member = await db.from("work_members").select("role").eq("work_id", workId).eq("user_id", userId).maybeSingle();
  const role = member.data?.role === "launcher" ? "launcher" : member.data ? "viewer" : null;
  return role ? { role, ownerId: work.data.owner_id } : null;
}
