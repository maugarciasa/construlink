import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { DocumentValidationError, MAX_DOCUMENT_BYTES, verifyDocumentBytes } from "@/modules/documents/content";
import { reserveDocument, uploadAndConfirmDocument } from "@/modules/documents/workflows";
import {
  constructionJournalSchema,
  constructionPhotoSchema,
  resolveOccurrenceSchema,
  stageProgressSchema,
  stageScheduleSchema,
} from "./schemas";
import type { ConstructionJournalEntry, ConstructionPhotoEntry, StageProgressOverview, StageProgressRevision, StageProgressTimelineEntry } from "./types";

type RpcError = { code?: string; message?: string } | null;
type RpcResult<T> = { data: T | null; error: RpcError };
type ProgressRpcClient = {
  rpc(name: string, args: Record<string, unknown>): Promise<RpcResult<unknown>>;
};

function progressClient(client: SupabaseClient): ProgressRpcClient {
  return client as unknown as ProgressRpcClient;
}

async function call<T>(client: SupabaseClient, name: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await progressClient(client).rpc(name, args);
  if (error) throw error;
  return data as T;
}

async function requireUser(client: SupabaseClient) {
  const { data, error } = await client.auth.getUser();
  if (error || !data.user) throw new Error("Sua sessão expirou. Entre novamente.");
  return data.user;
}

const progressResult = z.object({
  work_id: z.uuid(),
  stage_id: z.uuid(),
  revision: z.number().int().positive(),
  percentage: z.number().min(0).max(100),
  note: z.string().nullable(),
  progress_on: z.string().date(),
});

const journalResult = z.object({ id: z.uuid(), work_id: z.uuid(), stage_id: z.uuid().nullable() });

export async function recordStageProgress(client: SupabaseClient, input: unknown) {
  const data = stageProgressSchema.parse(input);
  await requireUser(client);
  return progressResult.parse(await call(client, "record_stage_progress", {
    p_work_id: data.workId,
    p_stage_id: data.stageId,
    p_expected_revision: data.expectedRevision,
    p_percentage: data.percentage,
    p_note: data.note || null,
    p_progress_on: data.progressOn || null,
  }));
}

export async function updateStageSchedule(client: SupabaseClient, input: unknown) {
  const data = stageScheduleSchema.parse(input);
  await requireUser(client);
  return call<{ stage_id: string; version: number }>(client, "update_stage_schedule", {
    p_work_id: data.workId,
    p_stage_id: data.stageId,
    p_expected_version: data.expectedVersion,
    p_planned_start_on: data.plannedStartOn || null,
    p_planned_end_on: data.plannedEndOn || null,
    p_actual_start_on: data.actualStartOn || null,
    p_actual_end_on: data.actualEndOn || null,
  });
}

export async function createConstructionJournalEntry(client: SupabaseClient, input: unknown) {
  const data = constructionJournalSchema.parse(input);
  await requireUser(client);
  return journalResult.parse(await call(client, "create_construction_journal_entry", {
    p_work_id: data.workId,
    p_stage_id: data.stageId || null,
    p_entry_type: data.entryType,
    p_occurred_on: data.occurredOn || null,
    p_title: data.title,
    p_body: data.body,
    p_priority: data.priority,
    p_weather: data.weather || null,
    p_field_conditions: data.fieldConditions || null,
  }));
}

export async function resolveConstructionOccurrence(client: SupabaseClient, input: unknown) {
  const data = resolveOccurrenceSchema.parse(input);
  await requireUser(client);
  return call<{ id: string; entry_id: string; resolved_on: string; note: string }>(client, "resolve_construction_occurrence", {
    p_work_id: data.workId,
    p_entry_id: data.entryId,
    p_note: data.note,
  });
}

export async function registerConstructionPhoto(client: SupabaseClient, input: unknown) {
  const data = constructionPhotoSchema.parse(input);
  await requireUser(client);
  const id = await call<unknown>(client, "register_construction_photo", {
    p_work_id: data.workId,
    p_document_id: data.documentId,
    p_stage_id: data.stageId || null,
    p_journal_entry_id: data.journalEntryId || null,
    p_captured_at: data.capturedAt || null,
    p_description: data.description || null,
  });
  return z.uuid().parse(id);
}

export async function uploadConstructionPhoto(
  client: SupabaseClient,
  input: {
    workId: string;
    stageId?: string;
    journalEntryId?: string;
    capturedAt?: string;
    description?: string;
    filename: string;
    mimeType: string;
    bytes: Uint8Array;
  },
): Promise<{ ok: true; documentId: string; photoId: string } | { ok: false; error: string; documentId?: string }> {
  if (input.bytes.byteLength > MAX_DOCUMENT_BYTES) return { ok: false, error: "A foto deve ter até 15 MiB." };
  try {
    await requireUser(client);
    const verified = verifyDocumentBytes(input.bytes, input.mimeType, input.bytes.byteLength);
    if (!verified.mimeType.startsWith("image/")) return { ok: false, error: "Escolha uma foto JPEG, PNG ou WebP." };
    const reservation = await reserveDocument(client, {
      workId: input.workId,
      filename: input.filename,
      mimeType: verified.mimeType,
      sizeBytes: verified.sizeBytes,
    });
    const uploaded = await uploadAndConfirmDocument(client, {
      workId: input.workId,
      documentId: reservation.documentId,
      filename: input.filename,
      mimeType: verified.mimeType,
      sizeBytes: verified.sizeBytes,
      bytes: input.bytes,
    });
    if (!uploaded.ok || !uploaded.documentId) {
      return { ok: false, error: uploaded.error ?? "Não foi possível confirmar a foto." };
    }
    const photoId = await registerConstructionPhoto(client, {
      workId: input.workId,
      documentId: uploaded.documentId,
      stageId: input.stageId ?? "",
      journalEntryId: input.journalEntryId ?? "",
      capturedAt: input.capturedAt ?? "",
      description: input.description ?? "",
    });
    return { ok: true, documentId: uploaded.documentId, photoId };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof DocumentValidationError ? error.message : "Não foi possível registrar a foto nesta obra.",
    };
  }
}

export async function getStageProgressOverview(client: SupabaseClient, workId: string) {
  await requireUser(client);
  return call<StageProgressOverview[]>(client, "stage_progress_overview", { p_work_id: z.uuid().parse(workId) });
}

export async function getStageProgressHistory(client: SupabaseClient, workId: string, stageId: string) {
  await requireUser(client);
  return call<StageProgressRevision[]>(client, "stage_progress_history", {
    p_work_id: z.uuid().parse(workId), p_stage_id: z.uuid().parse(stageId),
  });
}

export async function getConstructionJournalTimeline(client: SupabaseClient, workId: string) {
  await requireUser(client);
  return call<ConstructionJournalEntry[]>(client, "construction_journal_timeline", { p_work_id: z.uuid().parse(workId) });
}

export async function getConstructionPhotoTimeline(client: SupabaseClient, workId: string) {
  await requireUser(client);
  return call<ConstructionPhotoEntry[]>(client, "construction_photo_timeline", { p_work_id: z.uuid().parse(workId) });
}

export async function getStageProgressTimeline(client: SupabaseClient, workId: string) {
  await requireUser(client);
  return call<StageProgressTimelineEntry[]>(client, "stage_progress_timeline", { p_work_id: z.uuid().parse(workId) });
}

export async function getConstructionProgress(client: SupabaseClient, workId: string) {
  const parsedWorkId = z.uuid().parse(workId);
  const [stages, journal, photos, history] = await Promise.all([
    getStageProgressOverview(client, parsedWorkId),
    getConstructionJournalTimeline(client, parsedWorkId),
    getConstructionPhotoTimeline(client, parsedWorkId),
    getStageProgressTimeline(client, parsedWorkId),
  ]);
  return { stages, journal, photos, history };
}
