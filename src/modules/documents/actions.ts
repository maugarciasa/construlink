"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { formText } from "@/lib/form";
import { getSession } from "@/lib/supabase/server";
import { normalizeScanMimeType } from "@/modules/assistant/receipt-workflow";
import { MAX_RECEIPT_BYTES } from "@/modules/shared/receipt-limits";
import { ARCHIVED_WORK_ERROR, isArchivedWork } from "@/modules/works/archived";
import { type ActionState, NOT_SIGNED_IN, type ServiceResult } from "@/modules/shared/result";
import { requireWorkRole } from "@/modules/sharing/guard";
import { documentUrl, updateDocument, uploadDocument } from "./service";
import { deleteWorkFile } from "./work-files";

// Documentos são só do dono: acompanhante só lê e lançador nem vê a página.

const documentInput = (workId: string, formData: FormData) => ({
  workId,
  docType: formText(formData, "docType"),
  title: formText(formData, "title"),
  expiresOn: formText(formData, "expiresOn") || null,
});

export async function uploadDocumentAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const workId = formText(formData, "workId");
  const s = await requireWorkRole(workId, "owner");
  if (!("db" in s)) return s;
  const { access } = s;
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Escolha o arquivo do documento." };
  if (file.size > MAX_RECEIPT_BYTES) return { error: "O arquivo deve ter até 15 MiB." };
  if (await isArchivedWork(s.db, workId)) return { error: ARCHIVED_WORK_ERROR };
  // o nome do arquivo só serve para deduzir o tipo; no Storage o nome é sempre um uuid novo
  const result = await uploadDocument(
    s.db,
    access.ownerId,
    documentInput(workId, formData),
    { bytes: new Uint8Array(await file.arrayBuffer()), mimeType: normalizeScanMimeType(file.name, file.type) },
  );
  if (!result.ok) return { error: result.error };
  revalidatePath(`/obras/${workId}`, "layout");
  return { success: "Documento enviado", id: result.data.id };
}

const documentRefSchema = z.object({ workId: z.uuid(), id: z.uuid() });

/** Leitura: vale também para o acompanhante, e a RLS decide. */
export async function documentUrlAction(workId: string, id: string): Promise<ServiceResult<{ url: string }>> {
  const parsed = documentRefSchema.safeParse({ workId, id });
  if (!parsed.success) return { ok: false, error: "Documento não encontrado." };
  const s = await getSession();
  if (!s) return { ok: false, error: NOT_SIGNED_IN.error ?? "Entre na sua conta." };
  return documentUrl(s.db, parsed.data.workId, parsed.data.id);
}

export async function updateDocumentAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = documentRefSchema.safeParse({ workId: formText(formData, "workId"), id: formText(formData, "id") });
  if (!parsed.success) return { error: "Documento não encontrado" };
  const { workId, id } = parsed.data;
  const s = await requireWorkRole(workId, "owner");
  if (!("db" in s)) return s;
  if (await isArchivedWork(s.db, workId)) return { error: ARCHIVED_WORK_ERROR };
  const result = await updateDocument(s.db, id, documentInput(workId, formData));
  if (!result.ok) return { error: result.error };
  revalidatePath(`/obras/${workId}`, "layout");
  return { success: "Documento salvo", id };
}

export async function deleteDocumentAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = documentRefSchema.safeParse({ workId: formText(formData, "workId"), id: formText(formData, "id") });
  if (!parsed.success) return { error: "Documento não encontrado" };
  const { workId, id } = parsed.data;
  const s = await requireWorkRole(workId, "owner");
  if (!("db" in s)) return s;
  if (await isArchivedWork(s.db, workId)) return { error: ARCHIVED_WORK_ERROR };
  const result = await deleteWorkFile(s.db, id);
  if (!result.ok) return { error: result.error };
  revalidatePath(`/obras/${workId}`, "layout");
  return { success: "Documento excluído" };
}
