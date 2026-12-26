import { logActionError } from "@/lib/log";
import { fail, GENERIC_ERROR, type Db, type ServiceResult } from "@/modules/shared/result";
import { WORK_FILES_BUCKET, workFileObjects } from "@/modules/documents/work-files";
import { diaryEntryInputSchema } from "./schema";

export interface DiaryEntry {
  id: string; entryOn: string; weather: string | null; workers: number | null; note: string; progressPct: number | null;
  createdBy: string | null; photos: { id: string; path: string; title: string }[];
}

export async function saveDiaryEntry(db: Db, ownerId: string, input: unknown): Promise<ServiceResult<{ id: string }>> {
  const parsed = diaryEntryInputSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Dados inválidos");
  const v = parsed.data;
  // owner_id é o dono da obra (também quando quem grava é o lançador); created_by vem de auth.uid().
  const res = await db.from("work_diary_entries").insert({
    owner_id: ownerId, work_id: v.workId, entry_on: v.entryOn, weather: v.weather, workers: v.workers, note: v.note, progress_pct: v.progressPct,
  }).select("id").single();
  return res.error ? fail(GENERIC_ERROR) : { ok: true, data: { id: res.data.id } };
}

/** Corrige o texto e os dados do registro; as fotos não mudam. Só o dono (RLS): sem permissão nenhuma linha volta. */
export async function updateDiaryEntry(db: Db, id: string, input: unknown): Promise<ServiceResult> {
  const parsed = diaryEntryInputSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Dados inválidos");
  const v = parsed.data;
  const res = await db.from("work_diary_entries")
    .update({ entry_on: v.entryOn, weather: v.weather, workers: v.workers, note: v.note, progress_pct: v.progressPct })
    .eq("id", id).eq("work_id", v.workId).select("id");
  if (res.error || res.data.length === 0) return fail(GENERIC_ERROR);
  return { ok: true, data: undefined };
}

export async function listDiary(db: Db, workId: string, limit = 60): Promise<ServiceResult<DiaryEntry[]>> {
  const entries = await db.from("work_diary_entries")
    .select("id, entry_on, weather, workers, note, progress_pct, created_by")
    .eq("work_id", workId).order("entry_on", { ascending: false }).order("created_at", { ascending: false }).limit(limit);
  if (entries.error) return fail(GENERIC_ERROR);
  const ids = entries.data.map((e) => e.id);
  const files = ids.length
    ? await db.from("work_files").select("id, ref_id, title, storage_path").eq("kind", "diary").in("ref_id", ids).order("created_at")
    : { data: [], error: null };
  if (files.error) return fail(GENERIC_ERROR);
  return {
    ok: true,
    data: entries.data.map((e) => ({
      id: e.id, entryOn: e.entry_on, weather: e.weather, workers: e.workers, note: e.note, progressPct: e.progress_pct, createdBy: e.created_by,
      photos: (files.data ?? []).filter((f) => f.ref_id === e.id).map((f) => ({ id: f.id, path: f.storage_path, title: f.title })),
    })),
  };
}

export async function deleteDiaryEntry(db: Db, workId: string, id: string): Promise<ServiceResult> {
  // as linhas de work_files caem por ON DELETE CASCADE; os objetos do Storage saem aqui.
  const files = await db.from("work_files").select("storage_path").eq("kind", "diary").eq("work_id", workId).eq("ref_id", id);
  if (files.error) return fail(GENERIC_ERROR);
  const res = await db.from("work_diary_entries").delete().eq("id", id).eq("work_id", workId).select("id");
  if (res.error || res.data.length === 0) return fail(GENERIC_ERROR);
  const paths = files.data.flatMap((f) => workFileObjects(f.storage_path));
  if (paths.length) {
    const removed = await db.storage.from(WORK_FILES_BUCKET).remove(paths);
    if (removed.error) logActionError("deleteDiaryEntry storage", removed.error);
  }
  return { ok: true, data: undefined };
}
