"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { DOCUMENT_MIME_TYPES, MAX_DOCUMENT_BYTES, normalizeDocumentMimeType } from "./constants";
import { getDocumentUrl, reserveDocument, uploadAndConfirmDocument } from "./workflows";
import {
  appendLibraryVersionSchema,
  libraryNoticeWindowSchema,
  newLibraryItemSchema,
  updateLibraryItemSchema,
} from "./library-schemas";

type RpcResult = { data: unknown; error: { code?: string; message?: string } | null };
type LibraryRpcClient = {
  rpc(name: string, args: Record<string, unknown>): Promise<RpcResult>;
};

function rpcClient(client: Awaited<ReturnType<typeof createSupabaseServerClient>>) {
  return client as unknown as LibraryRpcClient;
}

function value(formData: FormData, key: string): string {
  const entry = formData.get(key);
  return typeof entry === "string" ? entry : "";
}

function fileValue(formData: FormData): File | null {
  const files = Array.from(formData.values()).filter((entry) => entry instanceof File);
  if (files.length > 1 || formData.getAll("file").length > 1) {
    throw new LibraryActionError("Envie somente um arquivo por versão.");
  }
  if (files.length === 0) return null;
  const file = formData.get("file");
  if (!(file instanceof File) || files[0] !== file) {
    throw new LibraryActionError("O arquivo deve ser enviado no campo de anexo.");
  }
  return file;
}

class LibraryActionError extends Error {
  constructor(message: string, readonly documentId?: string) {
    super(message);
  }
}

async function readyDocumentId(
  client: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  input: { workId: string; file: File | null; documentId?: string },
): Promise<string> {
  if (input.documentId) {
    const documentId = z.uuid().parse(input.documentId);
    if (!input.file) {
      try {
        await getDocumentUrl(client, input.workId, documentId);
      } catch {
        throw new LibraryActionError("Selecione novamente o mesmo arquivo para concluir o envio.", documentId);
      }
      return documentId;
    }
    const mimeType = normalizeDocumentMimeType(input.file.name, input.file.type);
    const retried = await uploadAndConfirmDocument(client, {
      workId: input.workId,
      documentId,
      filename: input.file.name,
      mimeType,
      sizeBytes: input.file.size,
      bytes: new Uint8Array(await input.file.arrayBuffer()),
    });
    if (!retried.ok) throw new LibraryActionError(retried.error ?? "Não foi possível concluir o envio.", documentId);
    return documentId;
  }

  if (!input.file) throw new LibraryActionError("Escolha um arquivo privado para anexar.");
  const mimeType = normalizeDocumentMimeType(input.file.name, input.file.type);
  if (!DOCUMENT_MIME_TYPES.includes(mimeType as (typeof DOCUMENT_MIME_TYPES)[number])
    || input.file.size < 1 || input.file.size > MAX_DOCUMENT_BYTES) {
    throw new LibraryActionError("Escolha PDF, JPEG, PNG ou WebP de até 15 MiB.");
  }

  const reservation = await reserveDocument(client, {
    workId: input.workId,
    filename: input.file.name,
    mimeType,
    sizeBytes: input.file.size,
  });
  const uploaded = await uploadAndConfirmDocument(client, {
    workId: input.workId,
    documentId: reservation.documentId,
    filename: input.file.name,
    mimeType,
    sizeBytes: input.file.size,
    bytes: new Uint8Array(await input.file.arrayBuffer()),
  });
  if (!uploaded.ok) {
    throw new LibraryActionError(uploaded.error ?? "Não foi possível concluir o envio.", reservation.documentId);
  }
  return reservation.documentId;
}

function itemFields(formData: FormData) {
  const category = value(formData, "category");
  const effectiveOn = value(formData, "effectiveOn");
  const expiresOn = value(formData, "expiresOn");
  return {
    workId: value(formData, "workId"),
    title: value(formData, "title"),
    category,
    description: value(formData, "description"),
    warrantyProvider: category === "warranty" ? value(formData, "warrantyProvider") : "",
    warrantyReference: category === "warranty" ? value(formData, "warrantyReference") : "",
    warrantyStartsOn: category === "warranty" ? effectiveOn : "",
    warrantyExpiresOn: category === "warranty" ? expiresOn : "",
    stageId: value(formData, "stageId"),
    environmentId: value(formData, "environmentId"),
    counterpartyId: value(formData, "counterpartyId"),
    tags: value(formData, "tags"),
    effectiveOn,
    expiresOn,
  };
}

export async function saveLibraryItemAction(formData: FormData) {
  const parsed = newLibraryItemSchema.safeParse({
    ...itemFields(formData),
    versionNote: value(formData, "versionNote"),
  });
  if (!parsed.success) return { ok: false as const, error: "Revise o título, a categoria e as datas do documento." };

  const client = await createSupabaseServerClient();
  let documentId: string | undefined;
  try {
    documentId = await readyDocumentId(client, {
      workId: parsed.data.workId,
      file: fileValue(formData),
      documentId: value(formData, "documentId") || undefined,
    });
    const { data, error } = await rpcClient(client).rpc("create_document_library_item_with_metadata", {
      p_work_id: parsed.data.workId,
      p_document_id: documentId,
      p_title: parsed.data.title,
      p_category: parsed.data.category,
      p_description: parsed.data.description,
      p_warranty_provider: parsed.data.warrantyProvider,
      p_warranty_reference: parsed.data.warrantyReference,
      p_version_note: parsed.data.versionNote,
      p_stage_id: parsed.data.stageId,
      p_environment_id: parsed.data.environmentId,
      p_counterparty_id: parsed.data.counterpartyId,
      p_tags: parsed.data.tags,
      p_effective_on: parsed.data.effectiveOn,
      p_expires_on: parsed.data.expiresOn,
    });
    if (error) throw new LibraryActionError("O arquivo foi guardado, mas não entrou na biblioteca. Tente concluir novamente.", documentId);
    const itemId = z.uuid().safeParse(data);
    if (!itemId.success) throw new LibraryActionError("O arquivo foi guardado, mas o retorno não pôde ser confirmado.", documentId);
    revalidatePath(`/obras/${parsed.data.workId}/documentos`);
    return { ok: true as const, itemId: itemId.data };
  } catch (error) {
    return {
      ok: false as const,
      error: error instanceof LibraryActionError ? error.message : "Não foi possível salvar o documento privado.",
      ...(error instanceof LibraryActionError && error.documentId ? { documentId: error.documentId } : {}),
    };
  }
}

export async function appendLibraryVersionAction(formData: FormData) {
  const parsed = appendLibraryVersionSchema.safeParse({
    workId: value(formData, "workId"),
    itemId: value(formData, "itemId"),
    versionNote: value(formData, "versionNote"),
  });
  if (!parsed.success) return { ok: false as const, error: "Não foi possível validar a nova versão." };

  const client = await createSupabaseServerClient();
  let documentId: string | undefined;
  try {
    documentId = await readyDocumentId(client, {
      workId: parsed.data.workId,
      file: fileValue(formData),
      documentId: value(formData, "documentId") || undefined,
    });
    const { data, error } = await rpcClient(client).rpc("append_document_library_version", {
      p_work_id: parsed.data.workId,
      p_library_item_id: parsed.data.itemId,
      p_document_id: documentId,
      p_version_note: parsed.data.versionNote,
    });
    if (error) throw new LibraryActionError("O arquivo foi guardado, mas não entrou no histórico. Tente concluir novamente.", documentId);
    const versionNumber = z.number().int().positive().safeParse(data);
    if (!versionNumber.success) throw new LibraryActionError("O arquivo foi guardado, mas o histórico não foi confirmado.", documentId);
    revalidatePath(`/obras/${parsed.data.workId}/documentos`);
    return { ok: true as const, versionNumber: versionNumber.data };
  } catch (error) {
    return {
      ok: false as const,
      error: error instanceof LibraryActionError ? error.message : "Não foi possível salvar esta versão privada.",
      ...(error instanceof LibraryActionError && error.documentId ? { documentId: error.documentId } : {}),
    };
  }
}

export async function updateLibraryItemAction(formData: FormData) {
  const parsed = updateLibraryItemSchema.safeParse({
    ...itemFields(formData),
    itemId: value(formData, "itemId"),
  });
  if (!parsed.success) return { ok: false as const, error: "Revise os dados e as datas do documento." };
  const client = await createSupabaseServerClient();
  const { data, error } = await rpcClient(client).rpc("update_document_library_item_with_metadata", {
    p_work_id: parsed.data.workId,
    p_library_item_id: parsed.data.itemId,
    p_title: parsed.data.title,
    p_category: parsed.data.category,
    p_description: parsed.data.description,
    p_warranty_provider: parsed.data.warrantyProvider,
    p_warranty_reference: parsed.data.warrantyReference,
    p_stage_id: parsed.data.stageId,
    p_environment_id: parsed.data.environmentId,
    p_counterparty_id: parsed.data.counterpartyId,
    p_tags: parsed.data.tags,
    p_effective_on: parsed.data.effectiveOn,
    p_expires_on: parsed.data.expiresOn,
  });
  if (error || data !== parsed.data.itemId) return { ok: false as const, error: "Não foi possível atualizar os dados deste documento." };
  revalidatePath(`/obras/${parsed.data.workId}/documentos`);
  return { ok: true as const };
}

export async function setLibraryNoticeWindowAction(formData: FormData) {
  const parsed = libraryNoticeWindowSchema.safeParse({
    workId: value(formData, "workId"),
    noticeWindowDays: value(formData, "noticeWindowDays"),
  });
  if (!parsed.success) return { ok: false as const, error: "Informe um prazo entre 0 e 365 dias." };
  const client = await createSupabaseServerClient();
  const { data, error } = await rpcClient(client).rpc("set_document_library_notice_window", {
    p_work_id: parsed.data.workId,
    p_notice_window_days: parsed.data.noticeWindowDays,
  });
  if (error || data !== parsed.data.noticeWindowDays) {
    return { ok: false as const, error: "Não foi possível salvar o prazo dos alertas." };
  }
  revalidatePath(`/obras/${parsed.data.workId}/documentos`);
  return { ok: true as const };
}

export async function openLibraryDocumentAction(workId: string, documentId: string) {
  const ids = z.object({ workId: z.uuid(), documentId: z.uuid() }).safeParse({ workId, documentId });
  if (!ids.success) return { ok: false as const, error: "Documento não encontrado ou acesso negado." };
  const client = await createSupabaseServerClient();
  try {
    return { ok: true as const, url: await getDocumentUrl(client, ids.data.workId, ids.data.documentId) };
  } catch {
    return { ok: false as const, error: "Documento não encontrado ou acesso negado." };
  }
}
