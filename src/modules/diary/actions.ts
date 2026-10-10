"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSession } from "@/lib/supabase/server";
import { formText } from "@/lib/form";
import { normalizeScanMimeType } from "@/modules/assistant/receipt-workflow";
import { attachWorkFile } from "@/modules/documents/work-files";
import { MAX_RECEIPT_BYTES } from "@/modules/expenses/receipt-limits";
import { MAX_REQUEST_PHOTO_BYTES } from "@/modules/expenses/form-helpers";
import { type ActionState, NOT_SIGNED_IN } from "@/modules/shared/result";
import { canLaunchExpense, getWorkAccess } from "@/modules/sharing/access";
import { READ_ONLY_ERROR } from "@/modules/sharing/invite";
import { deleteDiaryEntry, saveDiaryEntry } from "./service";

const MAX_DIARY_PHOTOS = 6;
const DIARY_PHOTO_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

const optionalNumber = (value: string) => (value.trim() === "" ? null : Number(value));

export async function saveDiaryEntryAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await getSession();
  if (!s) return NOT_SIGNED_IN;
  const workId = formText(formData, "workId");
  const access = await getWorkAccess(s.db, s.userId, workId);
  if (!access || !canLaunchExpense(access.role)) return { error: READ_ONLY_ERROR };
  const files = formData.getAll("photo").filter((file): file is File => file instanceof File && file.size > 0);
  if (files.length > MAX_DIARY_PHOTOS) return { error: `Escolha no máximo ${MAX_DIARY_PHOTOS} fotos.` };
  if (files.reduce((sum, file) => sum + file.size, 0) > MAX_REQUEST_PHOTO_BYTES) return { error: "As fotos juntas passam de 15 MiB. Escolha menos fotos." };
  const mimes = files.map((file) => normalizeScanMimeType(file.name, file.type));
  if (mimes.some((mime) => !DIARY_PHOTO_TYPES.has(mime))) return { error: "Fotos só em JPEG, PNG ou WebP." };
  if (files.some((file) => file.size > MAX_RECEIPT_BYTES)) return { error: "Cada foto deve ter até 15 MiB." };
  const saved = await saveDiaryEntry(s.db, access.ownerId, {
    workId,
    entryOn: formText(formData, "entryOn"),
    weather: formText(formData, "weather") || null,
    workers: optionalNumber(formText(formData, "workers")),
    note: formText(formData, "note"),
    progressPct: optionalNumber(formText(formData, "progressPct")),
  });
  if (!saved.ok) return { error: saved.error };
  for (const [index, file] of files.entries()) {
    // sessão do próprio usuário: o Storage grava o owner_id do JWT e a leitura do lançador depende disso
    const attached = await attachWorkFile(
      s.db, access.ownerId, workId, { kind: "diary", refId: saved.data.id, title: "Foto do diário" },
      { bytes: new Uint8Array(await file.arrayBuffer()), mimeType: mimes[index] },
    );
    if (!attached.ok) {
      revalidatePath(`/obras/${workId}`, "layout");
      return { error: `Entrada já criada, mas a foto ${index + 1} não subiu: ${attached.error}`, id: saved.data.id };
    }
  }
  revalidatePath(`/obras/${workId}`, "layout");
  return { success: "Registro salvo", id: saved.data.id };
}

const deleteSchema = z.object({ workId: z.uuid(), id: z.uuid() });

export async function deleteDiaryEntryAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const s = await getSession();
  if (!s) return NOT_SIGNED_IN;
  const parsed = deleteSchema.safeParse({ workId: formText(formData, "workId"), id: formText(formData, "id") });
  if (!parsed.success) return { error: "Registro não encontrado" };
  const { workId, id } = parsed.data;
  const access = await getWorkAccess(s.db, s.userId, workId);
  if (!access || access.role !== "owner") return { error: READ_ONLY_ERROR };
  const result = await deleteDiaryEntry(s.db, workId, id);
  if (!result.ok) return { error: result.error };
  revalidatePath(`/obras/${workId}`, "layout");
  return { success: "Registro excluído" };
}
