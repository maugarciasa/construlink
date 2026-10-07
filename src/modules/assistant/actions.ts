"use server";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createRateLimiter } from "@/lib/rate-limit";
import { logActionError } from "@/lib/log";
import { readScanConfig } from "./config";
import { createOpenAiProvider } from "./provider";
import {
  MAX_SCAN_RECEIPT_BYTES,
  normalizeScanMimeType,
  SCAN_MIME_TYPES,
  scanReceiptImage,
} from "./receipt-workflow";
import type { ReceiptExtractionOutput } from "./schemas";

const limiter = createRateLimiter({ windowMs: 60_000, maxRequests: 10 });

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

  try {
    const imageBase64 = Buffer.from(await file.arrayBuffer()).toString("base64");
    const data = await scanReceiptImage(createOpenAiProvider(config), { imageBase64, mimeType });
    return { ok: true, data };
  } catch (error) {
    logActionError("scanReceiptAction", error);
    return { ok: false, error: FALLBACK };
  }
}
