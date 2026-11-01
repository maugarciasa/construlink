"use server";

import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createRateLimiter } from "@/lib/rate-limit";
import { logActionError } from "@/lib/log";
import { todayISO } from "@/lib/format";
import { canSeeMoney, getWorkAccess } from "@/modules/sharing/access";
import { readScanConfig } from "../config";
import { buildProviders } from "../providers";
import { quotaError, reserveAiCall } from "../service";
import { composeAnswer, planQuestion } from "./workflow";
import { runTool } from "./tools";
import type { ToolResult } from "./plan";

const limiter = createRateLimiter({ windowMs: 60_000, maxRequests: 10 });
const inputSchema = z.object({
  workId: z.uuid(),
  question: z.string().trim().min(3, "Escreva sua pergunta.").max(300, "Pergunta longa demais (máximo 300 letras)."),
});

export type AskResult =
  | { ok: true; answer: string; used: ToolResult | null }
  | { ok: false; error: string };

const UNAVAILABLE = "Não consegui responder agora. Tente de novo em instantes.";
const OFF_TOPIC = "Eu respondo perguntas sobre os gastos desta obra, como total, categorias, fornecedores e contas a pagar. Tente reformular.";

export async function askAssistantAction(formData: FormData): Promise<AskResult> {
  const db = await createSupabaseServerClient();
  const {
    data: { user },
  } = await db.auth.getUser();
  if (!user) return { ok: false, error: "Entre novamente para usar o assistente." };
  if (!limiter.check(user.id).success) return { ok: false, error: "Muitas perguntas seguidas. Aguarde um minuto." };

  const parsed = inputSchema.safeParse({ workId: formData.get("workId"), question: formData.get("question") });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Pergunta inválida." };
  const { workId, question } = parsed.data;

  const access = await getWorkAccess(db, user.id, workId);
  if (!access || !canSeeMoney(access.role)) return { ok: false, error: "Obra não encontrada." };

  const config = readScanConfig();
  if (!config) return { ok: false, error: "Assistente indisponível no momento." };
  const providers = buildProviders(config);
  const today = todayISO();

  try {
    const quotaPlan = await reserveAiCall(db);
    if (quotaPlan !== "ok") return { ok: false, error: quotaError(quotaPlan) };
    const call = await planQuestion(providers, { question, today });
    if (!call) return { ok: true, answer: OFF_TOPIC, used: null };

    const result = await runTool(db, workId, call, today);
    if (!result) return { ok: false, error: UNAVAILABLE };

    const quotaAnswer = await reserveAiCall(db);
    if (quotaAnswer !== "ok") return { ok: false, error: quotaError(quotaAnswer) };
    const answer = await composeAnswer(providers, { question, result });
    return { ok: true, answer, used: result };
  } catch (error) {
    logActionError("askAssistantAction", error);
    return { ok: false, error: UNAVAILABLE };
  }
}
