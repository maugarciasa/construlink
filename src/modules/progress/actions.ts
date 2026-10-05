"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { logActionError } from "@/lib/log";
import { MAX_DOCUMENT_BYTES } from "@/modules/documents/content";
import { normalizeDocumentMimeType } from "@/modules/documents/constants";
import {
  constructionJournalSchema,
  constructionPhotoSchema,
  constructionPhotoUploadSchema,
  resolveOccurrenceSchema,
  stageProgressSchema,
  stageScheduleSchema,
} from "./schemas";
import {
  createConstructionJournalEntry,
  recordStageProgress,
  registerConstructionPhoto,
  resolveConstructionOccurrence,
  uploadConstructionPhoto,
  updateStageSchedule,
} from "./workflows";

export interface ProgressActionState {
  error?: string;
  success?: string;
}

function values(formData: FormData) {
  return Object.fromEntries([...formData.entries()].filter(([, value]) => typeof value === "string"));
}

function messageFor(action: string, error: unknown): string {
  if (error && typeof error === "object" && "code" in error && error.code === "40001") {
    return "Os dados mudaram em outra tela. Atualize a página e tente novamente.";
  }
  logActionError(action, error);
  return "Não foi possível salvar. Confira os dados e tente novamente.";
}

function revalidateWork(workId: string) {
  revalidatePath(`/obras/${workId}/evolucao`);
  revalidatePath(`/obras/${workId}`);
}

export async function recordStageProgressAction(_state: ProgressActionState, formData: FormData): Promise<ProgressActionState> {
  const parsed = stageProgressSchema.safeParse(values(formData));
  if (!parsed.success) return { error: "Informe percentual válido entre 0 e 100." };
  const client = await createSupabaseServerClient();
  try {
    await recordStageProgress(client, parsed.data);
    revalidateWork(parsed.data.workId);
    return { success: "Progresso registrado no histórico." };
  } catch (error) {
    return { error: messageFor("recordStageProgressAction", error) };
  }
}

export async function updateStageScheduleAction(_state: ProgressActionState, formData: FormData): Promise<ProgressActionState> {
  const parsed = stageScheduleSchema.safeParse(values(formData));
  if (!parsed.success) return { error: "Revise as datas e tente novamente." };
  const client = await createSupabaseServerClient();
  try {
    await updateStageSchedule(client, parsed.data);
    revalidateWork(parsed.data.workId);
    return { success: "Cronograma atualizado." };
  } catch (error) {
    return { error: messageFor("updateStageScheduleAction", error) };
  }
}

export async function createConstructionJournalEntryAction(
  _state: ProgressActionState,
  formData: FormData,
): Promise<ProgressActionState> {
  const parsed = constructionJournalSchema.safeParse(values(formData));
  if (!parsed.success) return { error: "Revise os dados do registro." };
  const client = await createSupabaseServerClient();
  try {
    await createConstructionJournalEntry(client, parsed.data);
    revalidateWork(parsed.data.workId);
    return { success: parsed.data.entryType === "occurrence" ? "Ocorrência registrada." : "Registro adicionado ao diário." };
  } catch (error) {
    return { error: messageFor("createConstructionJournalEntryAction", error) };
  }
}

export async function resolveConstructionOccurrenceAction(
  _state: ProgressActionState,
  formData: FormData,
): Promise<ProgressActionState> {
  const parsed = resolveOccurrenceSchema.safeParse(values(formData));
  if (!parsed.success) return { error: "Informe uma descrição para a resolução." };
  const client = await createSupabaseServerClient();
  try {
    await resolveConstructionOccurrence(client, parsed.data);
    revalidateWork(parsed.data.workId);
    return { success: "Ocorrência marcada como resolvida." };
  } catch (error) {
    return { error: messageFor("resolveConstructionOccurrenceAction", error) };
  }
}

export async function registerConstructionPhotoAction(_state: ProgressActionState, formData: FormData): Promise<ProgressActionState> {
  const parsed = constructionPhotoSchema.safeParse(values(formData));
  if (!parsed.success) return { error: "Revise os dados da foto." };
  const client = await createSupabaseServerClient();
  try {
    await registerConstructionPhoto(client, parsed.data);
    revalidateWork(parsed.data.workId);
    return { success: "Foto vinculada à evolução da obra." };
  } catch (error) {
    return { error: messageFor("registerConstructionPhotoAction", error) };
  }
}

export async function uploadConstructionPhotoAction(_state: ProgressActionState, formData: FormData): Promise<ProgressActionState> {
  const file = formData.get("file");
  if (!(file instanceof File)) return { error: "Escolha uma foto." };
  if (file.size < 1 || file.size > MAX_DOCUMENT_BYTES) return { error: "A foto deve ter entre 1 byte e 15 MiB." };
  const mimeType = normalizeDocumentMimeType(file.name, file.type);
  const parsed = constructionPhotoUploadSchema.safeParse({
    ...values(formData), filename: file.name, mimeType,
  });
  if (!parsed.success) return { error: "Escolha JPEG, PNG ou WebP e revise os dados da foto." };
  const client = await createSupabaseServerClient();
  const uploaded = await uploadConstructionPhoto(client, {
    ...parsed.data,
    bytes: new Uint8Array(await file.arrayBuffer()),
  });
  if (!uploaded.ok) return { error: uploaded.error };
  revalidateWork(parsed.data.workId);
  return { success: "Foto privada vinculada à evolução da obra." };
}
