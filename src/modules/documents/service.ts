import { todayISO } from "@/lib/format";
import { fail, GENERIC_ERROR, type Db, type ServiceResult } from "@/modules/shared/result";
import { READ_ONLY_ERROR } from "@/modules/sharing/invite";
import { expiryStatus, type ExpiryStatus } from "./expiry";
import { documentInputSchema } from "./schema";
import { attachWorkFile, signedWorkFileUrls, type DocType } from "./work-files";

const OPEN_ERROR = "Não foi possível abrir o documento. Tente de novo.";

export interface DocumentRow {
  id: string;
  docType: DocType;
  title: string;
  path: string;
  mimeType: string;
  sizeBytes: number;
  expiresOn: string | null;
  createdAt: string;
  status: ExpiryStatus;
}

/**
 * Só o dono da obra envia documentos. A conferência vem antes do upload: o lançador pode gravar objetos
 * na pasta da obra (fotos do diário) e não pode apagá-los, então uma recusa só na linha deixaria órfão.
 */
export async function uploadDocument(
  db: Db, ownerId: string, input: unknown, file: { bytes: Uint8Array; mimeType: string },
): Promise<ServiceResult<{ id: string }>> {
  const parsed = documentInputSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Dados inválidos");
  const { data: claims } = await db.auth.getClaims();
  if (claims?.claims.sub !== ownerId) return fail(READ_ONLY_ERROR);
  const { workId, docType, title, expiresOn } = parsed.data;
  return attachWorkFile(db, ownerId, workId, { kind: "document", docType, title, expiresOn: expiresOn ?? undefined }, file);
}

/** Corrige título, tipo e validade; o arquivo não muda. Só o dono (RLS): sem permissão nenhuma linha volta. */
export async function updateDocument(db: Db, id: string, input: unknown): Promise<ServiceResult> {
  const parsed = documentInputSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Dados inválidos");
  const { workId, docType, title, expiresOn } = parsed.data;
  const res = await db.from("work_files").update({ doc_type: docType, title, expires_on: expiresOn })
    .eq("id", id).eq("work_id", workId).eq("kind", "document").select("id");
  if (res.error || res.data.length === 0) return fail(GENERIC_ERROR);
  return { ok: true, data: undefined };
}

export async function listDocuments(db: Db, workId: string, today = todayISO()): Promise<ServiceResult<DocumentRow[]>> {
  const res = await db
    .from("work_files")
    .select("id, doc_type, title, storage_path, mime_type, size_bytes, expires_on, created_at")
    .eq("work_id", workId)
    .eq("kind", "document")
    .order("created_at", { ascending: false });
  if (res.error) return fail(GENERIC_ERROR);
  return {
    ok: true,
    data: res.data.map((f) => ({
      id: f.id,
      // kind = 'document' exige doc_type (check da tabela)
      docType: (f.doc_type ?? "outro") as DocType,
      title: f.title,
      path: f.storage_path,
      mimeType: f.mime_type,
      sizeBytes: f.size_bytes,
      expiresOn: f.expires_on,
      createdAt: f.created_at,
      status: expiryStatus(f.expires_on, today),
    })),
  };
}

/** Link novo para um documento da obra; sem acesso, a RLS não devolve a linha. */
export async function documentUrl(db: Db, workId: string, id: string): Promise<ServiceResult<{ url: string }>> {
  const row = await db.from("work_files").select("storage_path").eq("id", id).eq("work_id", workId).eq("kind", "document").maybeSingle();
  if (row.error) return fail(OPEN_ERROR);
  if (!row.data) return fail("Documento não encontrado.");
  const url = (await signedWorkFileUrls(db, [row.data.storage_path]))[row.data.storage_path];
  return url ? { ok: true, data: { url } } : fail(OPEN_ERROR);
}
