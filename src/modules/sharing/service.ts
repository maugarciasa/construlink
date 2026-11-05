import { z } from "zod";
import { fail, GENERIC_ERROR, type Db, type ServiceResult } from "@/modules/shared/result";
import { acceptInviteErrorMessage, type InviteRole, invitePath, READ_ONLY_ERROR } from "./invite";

const workIdSchema = z.uuid();
const tokenSchema = z.string().trim().toLowerCase().pipe(z.uuid());
const memberSchema = z.object({ workId: z.uuid(), userId: z.uuid() });
const roleSchema = z.enum(["viewer", "launcher"]);
const inviteeEmailSchema = z.string().trim().toLowerCase().max(254, "E-mail longo demais.").email("Informe um e-mail válido.");

const INVALID_WORK = "Obra inválida.";
const INVALID_LINK = "Link de convite inválido. Confira se copiou o endereço inteiro.";

export interface PendingInvite { token: string; expiresAt: string; inviteeEmail: string | null }
export interface WorkMember { userId: string; role: InviteRole; joinedAt: string; inviteeEmail?: string | null }

export async function createInvite(db: Db, workId: unknown, role: unknown, inviteeEmail?: unknown): Promise<ServiceResult<{ token: string; path: string; expiresAt: string }>> {
  const parsed = workIdSchema.safeParse(workId);
  if (!parsed.success) return fail(INVALID_WORK);
  const parsedRole = roleSchema.safeParse(role);
  if (!parsedRole.success) return fail("Papel inválido.");
  const rawEmail = typeof inviteeEmail === "string" ? inviteeEmail.trim() : "";
  const email = rawEmail === "" ? undefined : inviteeEmailSchema.safeParse(rawEmail);
  if (email && !email.success) return fail(email.error.issues[0]?.message ?? "E-mail inválido.");
  // owner_id vem de auth.uid(); a FK (work_id, owner_id) recusa obra que não é do usuário.
  const res = await db.from("work_invites")
    .insert({ work_id: parsed.data, role: parsedRole.data, ...(email ? { invitee_email: email.data } : {}) })
    .select("token, expires_at").single();
  if (res.error) return fail(res.error.code === "23503" || res.error.code === "42501" ? READ_ONLY_ERROR : GENERIC_ERROR);
  return { ok: true, data: { token: res.data.token, path: invitePath(res.data.token), expiresAt: res.data.expires_at } };
}

export async function listPendingInvites(db: Db, workId: unknown): Promise<ServiceResult<PendingInvite[]>> {
  const parsed = workIdSchema.safeParse(workId);
  if (!parsed.success) return fail(INVALID_WORK);
  const res = await db
    .from("work_invites")
    .select("token, expires_at, invitee_email")
    .eq("work_id", parsed.data)
    .is("accepted_by", null)
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false });
  if (res.error) return fail("Não foi possível carregar os convites.");
  return { ok: true, data: res.data.map((row) => ({ token: row.token, expiresAt: row.expires_at, inviteeEmail: row.invitee_email })) };
}

export async function listMembers(db: Db, workId: unknown): Promise<ServiceResult<WorkMember[]>> {
  const parsed = workIdSchema.safeParse(workId);
  if (!parsed.success) return fail(INVALID_WORK);
  const res = await db.from("work_members").select("user_id, role, created_at").eq("work_id", parsed.data).order("created_at");
  if (res.error) return fail("Não foi possível carregar quem tem acesso.");
  return { ok: true, data: res.data.map((row) => ({ userId: row.user_id, role: roleSchema.catch("viewer").parse(row.role), joinedAt: row.created_at })) };
}

export async function removeMember(db: Db, workId: unknown, userId: unknown): Promise<ServiceResult> {
  const parsed = memberSchema.safeParse({ workId, userId });
  if (!parsed.success) return fail("Pessoa inválida.");
  const res = await db.from("work_members").delete().eq("work_id", parsed.data.workId).eq("user_id", parsed.data.userId).select("user_id");
  if (res.error || res.data.length === 0) return fail("Não foi possível remover o acesso. Tente de novo.");
  return { ok: true, data: undefined };
}

export async function revokeInvite(db: Db, token: unknown): Promise<ServiceResult> {
  const parsed = tokenSchema.safeParse(token);
  if (!parsed.success) return fail(INVALID_LINK);
  const res = await db.from("work_invites").delete().eq("token", parsed.data).is("accepted_by", null).select("token");
  if (res.error || res.data.length === 0) return fail("Não foi possível cancelar o link. Tente de novo.");
  return { ok: true, data: undefined };
}

export async function acceptInvite(db: Db, token: unknown): Promise<ServiceResult<{ workId: string }>> {
  const parsed = tokenSchema.safeParse(token);
  if (!parsed.success) return fail(INVALID_LINK);
  // Só o dono enxerga o convite (RLS): abrir o próprio link não deve gastá-lo.
  const own = await db.from("work_invites").select("token").eq("token", parsed.data).maybeSingle();
  if (own.data) return fail("Este link é seu. Envie para a pessoa que vai acompanhar a obra.");
  const res = await db.rpc("accept_work_invite", { p_token: parsed.data });
  if (res.error || !res.data) return fail(acceptInviteErrorMessage(res.error ?? {}));
  return { ok: true, data: { workId: res.data } };
}
