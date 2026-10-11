import { z } from "zod";
import { fail, GENERIC_ERROR, type Db, type ServiceResult } from "@/modules/shared/result";
import { READ_ONLY_ERROR } from "@/modules/sharing/invite";
import { publicLinkInputSchema } from "./schemas";
import { parsePublicSummary, type PublicSummary } from "./summary";

export interface PublicLink {
  token: string; title: string | null;
  showTotals: boolean; showCategories: boolean; showBudget: boolean; showProgress: boolean; expiresAt: string | null;
}

export const publicLinkPath = (token: string) => `/transparencia/${token}`;

export async function createPublicLink(db: Db, input: unknown): Promise<ServiceResult<{ token: string }>> {
  const parsed = publicLinkInputSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Dados inválidos");
  const v = parsed.data;
  const expiresAt = v.expiresInDays ? new Date(Date.now() + v.expiresInDays * 86_400_000).toISOString() : null;
  // owner_id vem de auth.uid(); a FK (work_id, owner_id) recusa obra que não é do usuário.
  const res = await db.from("work_public_links")
    .insert({ work_id: v.workId, title: v.title, show_totals: v.showTotals, show_categories: v.showCategories, show_budget: v.showBudget, show_progress: v.showProgress, expires_at: expiresAt })
    .select("token").single();
  if (res.error) return fail(res.error.code === "23503" || res.error.code === "42501" ? READ_ONLY_ERROR : GENERIC_ERROR);
  return { ok: true, data: { token: res.data.token } };
}

export async function listPublicLinks(db: Db, workId: unknown): Promise<ServiceResult<PublicLink[]>> {
  const id = z.uuid().safeParse(workId);
  if (!id.success) return fail("Obra inválida.");
  const res = await db.from("work_public_links")
    .select("token, title, show_totals, show_categories, show_budget, show_progress, expires_at")
    .eq("work_id", id.data).order("created_at", { ascending: false });
  if (res.error) return fail("Não foi possível carregar os links.");
  const now = Date.now();
  return {
    ok: true,
    data: res.data
      .filter((r) => !r.expires_at || Date.parse(r.expires_at) > now)
      .map((r) => ({ token: r.token, title: r.title, showTotals: r.show_totals, showCategories: r.show_categories, showBudget: r.show_budget, showProgress: r.show_progress, expiresAt: r.expires_at })),
  };
}

export async function revokePublicLink(db: Db, token: unknown): Promise<ServiceResult> {
  const id = z.uuid().safeParse(token);
  if (!id.success) return fail("Link inválido.");
  const res = await db.from("work_public_links").delete().eq("token", id.data).select("token");
  if (res.error || res.data.length === 0) return fail("Não foi possível desligar o link. Tente de novo.");
  return { ok: true, data: undefined };
}

/** null para qualquer caso sem resumo (token malformado, inexistente, apagado, vencido ou erro): a página responde 404 igual. */
export async function loadPublicSummary(db: Db, token: unknown): Promise<PublicSummary | null> {
  const id = z.uuid().safeParse(token);
  if (!id.success) return null;
  const res = await db.rpc("get_public_summary", { p_token: id.data });
  return res.error ? null : parsePublicSummary(res.data);
}
