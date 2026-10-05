"use server";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { logActionError } from "@/lib/log";
import { DOCUMENT_MIME_TYPES, MAX_DOCUMENT_BYTES, normalizeDocumentMimeType } from "./constants";
import { getDocumentUrl, reserveDocument, uploadAndConfirmDocument } from "./workflows";

function value(formData: FormData, key: string): string {
  const entry = formData.get(key);
  return typeof entry === "string" ? entry : "";
}

export async function reserveDocumentAction(formData: FormData) {
  const workId = value(formData, "workId");
  const filename = value(formData, "filename");
  const mimeType = normalizeDocumentMimeType(filename, value(formData, "mimeType"));
  const sizeBytes = Number(value(formData, "sizeBytes"));
  if (!DOCUMENT_MIME_TYPES.includes(mimeType as (typeof DOCUMENT_MIME_TYPES)[number])
      || !Number.isSafeInteger(sizeBytes) || sizeBytes < 1 || sizeBytes > MAX_DOCUMENT_BYTES) {
    return { ok: false as const, error: "Escolha PDF, JPEG, PNG ou WebP de até 15 MiB." };
  }

  const supabase = await createSupabaseServerClient();
  try {
    const reservation = await reserveDocument(supabase, { workId, filename, mimeType, sizeBytes });
    return { ok: true as const, reservation: { documentId: reservation.documentId } };
  } catch (error) {
    logActionError("reserveDocumentAction", error);
    return { ok: false as const, error: "Não foi possível reservar o comprovante para esta obra." };
  }
}

export async function uploadDocumentAction(formData: FormData) {
  const file = formData.get("file");
  const workId = value(formData, "workId");
  const documentId = value(formData, "documentId");
  if (!(file instanceof File)) return { ok: false as const, error: "Escolha o arquivo do comprovante." };
  if (file.size < 1 || file.size > MAX_DOCUMENT_BYTES) {
    return { ok: false as const, error: "O arquivo deve ter entre 1 byte e 15 MiB." };
  }

  const mimeType = normalizeDocumentMimeType(file.name, file.type);
  const supabase = await createSupabaseServerClient();
  try {
    const result = await uploadAndConfirmDocument(supabase, {
      workId,
      documentId,
      filename: file.name,
      mimeType,
      sizeBytes: file.size,
      bytes: new Uint8Array(await file.arrayBuffer()),
    });
    return result.ok
      ? { ok: true as const, documentId: result.documentId }
      : { ok: false as const, error: result.error ?? "Não foi possível confirmar o comprovante." };
  } catch (error) {
    logActionError("uploadDocumentAction", error);
    return { ok: false as const, error: "Não foi possível confirmar o comprovante." };
  }
}

export async function getDocumentUrlAction(workId: string, documentId: string) {
  const supabase = await createSupabaseServerClient();
  try {
    return { ok: true as const, url: await getDocumentUrl(supabase, workId, documentId) };
  } catch (error) {
    logActionError("getDocumentUrlAction", error);
    return { ok: false as const, error: "Comprovante não encontrado ou acesso não autorizado." };
  }
}


