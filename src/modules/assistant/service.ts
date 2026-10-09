import type { Db } from "@/modules/shared/result";

/** Teto diário de chamadas pagas (leitura de nota e de áudio): por usuário e somado no app. Contado no banco, vale entre instâncias. */
export const AI_CALLS_PER_USER_PER_DAY = 40;
export const AI_CALLS_PER_DAY = 300;
const AI_DAILY_LIMIT_MESSAGE = "Limite diário de leituras atingido. Preencha à mão ou tente amanhã.";
const AI_QUOTA_UNAVAILABLE_MESSAGE = "Leitura indisponível agora. Preencha à mão.";

/** Reserva uma chamada paga. Falha do banco fecha a porta: sem confirmação da cota, não há chamada. */
export async function reserveAiCall(db: Db): Promise<"ok" | "limited" | "unavailable"> {
  const res = await db.rpc("consume_ai_call", { p_user_limit: AI_CALLS_PER_USER_PER_DAY, p_global_limit: AI_CALLS_PER_DAY });
  if (res.error) return "unavailable";
  return res.data ? "ok" : "limited";
}

export function quotaError(quota: "limited" | "unavailable") {
  return quota === "limited" ? AI_DAILY_LIMIT_MESSAGE : AI_QUOTA_UNAVAILABLE_MESSAGE;
}

export async function listWorkCategories(db: Db, workId: string) {
  const res = await db.from("categories").select("id, name").eq("work_id", workId).order("position");
  return res.error ? [] : res.data;
}
