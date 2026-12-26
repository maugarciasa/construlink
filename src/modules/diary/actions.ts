"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { formText } from "@/lib/form";
import { normalizeScanMimeType } from "@/modules/assistant/receipt-workflow";
import { attachWorkFile } from "@/modules/documents/work-files";
import { contentId } from "@/modules/shared/content-id";
import { MAX_RECEIPT_BYTES, MAX_REQUEST_PHOTO_BYTES } from "@/modules/shared/receipt-limits";
import { GENERIC_ERROR, type ActionState } from "@/modules/shared/result";
import { requireWorkRole } from "@/modules/sharing/guard";
import { ARCHIVED_WORK_ERROR, isArchivedWork } from "@/modules/works/archived";
import { deleteDiaryEntry, saveDiaryEntry, updateDiaryEntry } from "./service";

const MAX_DIARY_PHOTOS = 6;
const DIARY_PHOTO_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

const optionalNumber = (value: string) => (value.trim() === "" ? null : Number(value));
const entryInput = (workId: string, formData: FormData) => ({
  workId,
  entryOn: formText(formData, "entryOn"),
  weather: formText(formData, "weather") || null,
  workers: optionalNumber(formText(formData, "workers")),
  note: formText(formData, "note"),
  progressPct: optionalNumber(formText(formData, "progressPct")),
});

export async function saveDiaryEntryAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const workId = formText(formData, "workId");
  const s = await requireWorkRole(workId, "launcher");
  if (!("db" in s)) return s;
  if (await isArchivedWork(s.db, workId)) return { error: ARCHIVED_WORK_ERROR };
  const { access } = s;
  const files = formData.getAll("photo").filter((file): file is File => file instanceof File && file.size > 0);
  if (files.length > MAX_DIARY_PHOTOS) return { error: `Escolha no máximo ${MAX_DIARY_PHOTOS} fotos.` };
  if (files.reduce((sum, file) => sum + file.size, 0) > MAX_REQUEST_PHOTO_BYTES) return { error: "As fotos juntas passam de 15 MiB. Escolha menos fotos." };
  const mimes = files.map((file) => normalizeScanMimeType(file.name, file.type));
  if (mimes.some((mime) => !DIARY_PHOTO_TYPES.has(mime))) return { error: "Fotos só em JPEG, PNG ou WebP." };
  if (files.some((file) => file.size > MAX_RECEIPT_BYTES)) return { error: "Cada foto deve ter até 15 MiB." };

  const retryId = z.uuid().safeParse(formText(formData, "id")).data;
  let entryId = retryId;
  if (retryId) {
    const existing = await s.db.from("work_diary_entries").select("id").eq("id", retryId).eq("work_id", workId).maybeSingle();
    if (existing.error) return { error: GENERIC_ERROR, id: retryId };
    if (!existing.data) entryId = undefined;
  }

  if (!entryId) {
    const saved = await saveDiaryEntry(s.db, access.ownerId, entryInput(workId, formData));
    if (!saved.ok) return { error: saved.error };
    entryId = saved.data.id;
  }

  for (const [index, file] of files.entries()) {
    // sessão do próprio usuário: o Storage grava o owner_id do JWT e a leitura do lançador depende disso
    const bytes = new Uint8Array(await file.arrayBuffer());
    const attached = await attachWorkFile(
      s.db, access.ownerId, workId, { kind: "diary", refId: entryId, title: "Foto do diário" },
      { bytes, mimeType: mimes[index] },
      contentId([entryId], bytes),
    );
    if (!attached.ok) {
      revalidatePath(`/obras/${workId}`, "layout");
      return { error: `Entrada já criada, mas a foto ${index + 1} não subiu: ${attached.error}`, id: entryId };
    }
  }
  revalidatePath(`/obras/${workId}`, "layout");
  return { success: "Registro salvo", id: entryId };
}

const entryRefSchema = z.object({ workId: z.uuid(), id: z.uuid() });

export async function updateDiaryEntryAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = entryRefSchema.safeParse({ workId: formText(formData, "workId"), id: formText(formData, "id") });
  if (!parsed.success) return { error: "Registro não encontrado" };
  const { workId, id } = parsed.data;
  const s = await requireWorkRole(workId, "owner");
  if (!("db" in s)) return s;
  if (await isArchivedWork(s.db, workId)) return { error: ARCHIVED_WORK_ERROR };
  const result = await updateDiaryEntry(s.db, id, entryInput(workId, formData));
  if (!result.ok) return { error: result.error };
  revalidatePath(`/obras/${workId}`, "layout");
  return { success: "Registro salvo", id };
}

export async function deleteDiaryEntryAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = entryRefSchema.safeParse({ workId: formText(formData, "workId"), id: formText(formData, "id") });
  if (!parsed.success) return { error: "Registro não encontrado" };
  const { workId, id } = parsed.data;
  const s = await requireWorkRole(workId, "owner");
  if (!("db" in s)) return s;
  if (await isArchivedWork(s.db, workId)) return { error: ARCHIVED_WORK_ERROR };
  const result = await deleteDiaryEntry(s.db, workId, id);
  if (!result.ok) return { error: result.error };
  revalidatePath(`/obras/${workId}`, "layout");
  return { success: "Registro excluído" };
}
