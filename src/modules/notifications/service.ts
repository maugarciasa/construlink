import { fail, GENERIC_ERROR, type Db, type ServiceResult } from "@/modules/shared/result";
import { prefsSchema, subscriptionSchema } from "./schemas";

export async function saveSubscription(db: Db, userId: string, input: unknown): Promise<ServiceResult> {
  const parsed = subscriptionSchema.safeParse(input);
  if (!parsed.success) return fail("Aparelho não suportado para avisos.");
  const { endpoint, keys } = parsed.data;
  // A tabela só concede select/insert/delete (sem update): reativar no mesmo aparelho
  // troca a linha (apaga a do endpoint, que a RLS limita ao próprio usuário, e insere).
  const removed = await db.from("push_subscriptions").delete().eq("endpoint", endpoint);
  if (removed.error) return fail(GENERIC_ERROR);
  const res = await db.from("push_subscriptions").insert({ user_id: userId, endpoint, p256dh: keys.p256dh, auth: keys.auth });
  return res.error ? fail(GENERIC_ERROR) : { ok: true, data: undefined };
}

export async function removeSubscription(db: Db, endpoint: unknown): Promise<ServiceResult> {
  const parsed = subscriptionSchema.shape.endpoint.safeParse(endpoint);
  if (!parsed.success) return fail("Aparelho inválido.");
  const res = await db.from("push_subscriptions").delete().eq("endpoint", parsed.data);
  return res.error ? fail(GENERIC_ERROR) : { ok: true, data: undefined };
}

export async function loadPrefs(db: Db): Promise<{ enabled: boolean; daysBefore: number; devices: number }> {
  const [prefs, devices] = await Promise.all([
    db.from("notification_prefs").select("enabled, days_before").maybeSingle(),
    db.from("push_subscriptions").select("id", { count: "exact", head: true }),
  ]);
  return { enabled: prefs.data?.enabled ?? true, daysBefore: prefs.data?.days_before ?? 3, devices: devices.count ?? 0 };
}

export async function savePrefs(db: Db, userId: string, input: unknown): Promise<ServiceResult> {
  const parsed = prefsSchema.safeParse(input);
  if (!parsed.success) return fail("Antecedência inválida. Escolha de 0 a 14 dias.");
  const res = await db.from("notification_prefs").upsert(
    { user_id: userId, enabled: parsed.data.enabled, days_before: parsed.data.daysBefore },
    { onConflict: "user_id" },
  );
  return res.error ? fail(GENERIC_ERROR) : { ok: true, data: undefined };
}
