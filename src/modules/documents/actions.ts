"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSession } from "@/lib/supabase/server";
import { formText } from "@/lib/form";
import { normalizeScanMimeType } from "@/modules/assistant/receipt-workflow";
import { MAX_RECEIPT_BYTES } from "@/modules/expenses/receipt-limits";
import { type ActionState, NOT_SIGNED_IN } from "@/modules/shared/result";
import { getWorkAccess } from "@/modules/sharing/access";
import { READ_ONLY_ERROR } from "@/modules/sharing/invite";
import { uploadDocument } from "./service";
import { deleteWorkFile } from "./work-files";

// Documentos são só do dono: acompanhante só lê e lançador nem vê a página.

export async function uploadDocumentAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await getSession();
  if (!s) return NOT_SIGNED_IN;
  const workId = formText(formData, "workId");
  const access = await getWorkAccess(s.db, s.userId, workId);
  if (!access || access.role !== "owner") return { error: READ_ONLY_ERROR };
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Escolha o arquivo do documento." };
  if (file.size > MAX_RECEIPT_BYTES) return { error: "O arquivo deve ter até 15 MiB." };
  // o nome do arquivo só serve para deduzir o tipo; no Storage o nome é sempre um uuid novo
  const result = await uploadDocument(
    s.db,
    access.ownerId,
    {
      workId,
      docType: formText(formData, "docType"),
      title: formText(formData, "title"),
      expiresOn: formText(formData, "expiresOn") || null,
    },
    { bytes: new Uint8Array(await file.arrayBuffer()), mimeType: normalizeScanMimeType(file.name, file.type) },
  );
  if (!result.ok) return { error: result.error };
  revalidatePath(`/obras/${workId}`, "layout");
  return { success: "Documento enviado", id: result.data.id };
}

const deleteSchema = z.object({ workId: z.uuid(), id: z.uuid() });

export async function deleteDocumentAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await getSession();
  if (!s) return NOT_SIGNED_IN;
  const parsed = deleteSchema.safeParse({ workId: formText(formData, "workId"), id: formText(formData, "id") });
  if (!parsed.success) return { error: "Documento não encontrado" };
  const { workId, id } = parsed.data;
  const access = await getWorkAccess(s.db, s.userId, workId);
  if (!access || access.role !== "owner") return { error: READ_ONLY_ERROR };
  const result = await deleteWorkFile(s.db, id);
  if (!result.ok) return { error: result.error };
  revalidatePath(`/obras/${workId}`, "layout");
  return { success: "Documento excluído" };
}
