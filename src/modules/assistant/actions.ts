"use server";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createRateLimiter } from "@/lib/rate-limit";
import type { Db } from "@/modules/shared/result";
import { logActionError } from "@/lib/log";
import { todayISO } from "@/lib/format";
import { readScanConfig } from "./config";
import { AUDIO_MIME_TYPES, MAX_AUDIO_BYTES, normalizeAudioMimeType, transcribeAudio } from "./audio";
import { createOpenAiProvider, createOpenRouterProvider } from "./provider";
import {
  MAX_SCAN_RECEIPT_BYTES,
  normalizeScanMimeType,
  SCAN_MIME_TYPES,
  scanReceiptImage,
} from "./receipt-workflow";
import type { ReceiptExtractionOutput } from "./schemas";
import { extractExpenseFromText, matchCategoryId } from "./voice-workflow";

const limiter = createRateLimiter({ windowMs: 60_000, maxRequests: 10 });

/** Teto diário de chamadas pagas (leitura de nota e de áudio): por usuário e somado no app. Contado no banco, vale entre instâncias. */
const AI_CALLS_PER_USER_PER_DAY = 40;
const AI_CALLS_PER_DAY = 300;
const AI_DAILY_LIMIT_MESSAGE = "Limite diário de leituras atingido. Preencha à mão ou tente amanhã.";
const AI_QUOTA_UNAVAILABLE_MESSAGE = "Leitura indisponível agora. Preencha à mão.";

/** Reserva uma chamada paga. Falha do banco fecha a porta: sem confirmação da cota, não há chamada. */
async function reserveAiCall(db: Db): Promise<"ok" | "limited" | "unavailable"> {
  const res = await db.rpc("consume_ai_call", { p_user_limit: AI_CALLS_PER_USER_PER_DAY, p_global_limit: AI_CALLS_PER_DAY });
  if (res.error) return "unavailable";
  return res.data ? "ok" : "limited";
}

function quotaError(quota: "limited" | "unavailable") {
  return quota === "limited" ? AI_DAILY_LIMIT_MESSAGE : AI_QUOTA_UNAVAILABLE_MESSAGE;
}

export type ScanReceiptResult = { ok: true; data: ReceiptExtractionOutput } | { ok: false; error: string };

const FALLBACK = "Não consegui ler a nota, preencha à mão";

export async function scanReceiptAction(formData: FormData): Promise<ScanReceiptResult> {
  const db = await createSupabaseServerClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) return { ok: false, error: "Entre novamente para ler a nota." };

  if (!limiter.check(user.id).success) {
    return { ok: false, error: "Muitas leituras seguidas. Aguarde um minuto ou preencha à mão." };
  }

  const file = formData.get("file");
  if (!(file instanceof File)) return { ok: false, error: "Escolha o arquivo da nota." };
  if (file.size < 1 || file.size > MAX_SCAN_RECEIPT_BYTES) return { ok: false, error: "O arquivo deve ter entre 1 byte e 15 MiB." };
  const mimeType = normalizeScanMimeType(file.name, file.type);
  if (!(SCAN_MIME_TYPES as readonly string[]).includes(mimeType)) {
    return { ok: false, error: "Formato não suportado. Envie PDF, JPEG, PNG ou WebP." };
  }

  const config = readScanConfig();
  if (!config) return { ok: false, error: "Leitura de nota offline. Preencha à mão." };
  const quota = await reserveAiCall(db);
  if (quota !== "ok") return { ok: false, error: quotaError(quota) };

  try {
    const imageBase64 = Buffer.from(await file.arrayBuffer()).toString("base64");
    const providers = buildProviders(config);
    const data = await scanReceiptImage(providers, { imageBase64, mimeType });
    return { ok: true, data };
  } catch (error) {
    logActionError("scanReceiptAction", error);
    return { ok: false, error: FALLBACK };
  }
}

function buildProviders(config: NonNullable<ReturnType<typeof readScanConfig>>) {
  const { openai, openrouter, maxOutputTokens } = config;
  return [
    ...(openai ? [createOpenAiProvider({ ...openai, maxOutputTokens })] : []),
    ...(openrouter ? [createOpenRouterProvider({ ...openrouter, maxOutputTokens })] : []),
  ];
}

export interface VoiceExpenseData {
  transcript: string;
  amountCents: number | null;
  description: string | null;
  counterparty: string | null;
  categoryId: string | null;
  occurredOn: string | null;
}

export type TranscribeExpenseResult = { ok: true; data: VoiceExpenseData } | { ok: false; error: string };

const VOICE_FALLBACK = "Não entendi o áudio, preencha à mão";

export async function transcribeExpenseAction(formData: FormData): Promise<TranscribeExpenseResult> {
  const db = await createSupabaseServerClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) return { ok: false, error: "Entre novamente para usar o áudio." };

  if (!limiter.check(user.id).success) {
    return { ok: false, error: "Muitos áudios seguidos. Aguarde um minuto ou preencha à mão." };
  }

  const file = formData.get("file");
  const workId = formData.get("workId");
  if (!(file instanceof File) || typeof workId !== "string") return { ok: false, error: "Grave o áudio de novo." };
  if (file.size < 1 || file.size > MAX_AUDIO_BYTES) return { ok: false, error: "O áudio deve ter até 8 MiB (cerca de 2 minutos)." };
  const mimeType = normalizeAudioMimeType(file.name, file.type);
  if (!AUDIO_MIME_TYPES.includes(mimeType)) return { ok: false, error: "Formato de áudio não suportado neste aparelho." };

  const config = readScanConfig();
  if (!config?.openai) return { ok: false, error: "Áudio offline. Preencha à mão." };

  const categories = await db.from("categories").select("id, name").eq("work_id", workId).order("position");
  if (categories.error || !categories.data.length) return { ok: false, error: "Obra não encontrada." };
  const quota = await reserveAiCall(db);
  if (quota !== "ok") return { ok: false, error: quotaError(quota) };

  try {
    const transcript = await transcribeAudio(
      { apiKey: config.openai.apiKey, model: config.transcribeModel },
      { bytes: new Uint8Array(await file.arrayBuffer()), mimeType },
    );
    const extracted = await extractExpenseFromText(buildProviders(config), {
      transcript,
      today: todayISO(),
      categories: categories.data.map((category) => category.name),
    });
    return {
      ok: true,
      data: {
        transcript,
        amountCents: extracted.amountCents,
        description: extracted.description,
        counterparty: extracted.counterpartyName,
        categoryId: matchCategoryId(categories.data, extracted.categoryName),
        occurredOn: extracted.occurredOn,
      },
    };
  } catch (error) {
    logActionError("transcribeExpenseAction", error);
    return { ok: false, error: VOICE_FALLBACK };
  }
}
