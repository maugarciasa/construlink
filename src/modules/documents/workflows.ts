import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { DOCUMENT_MIME_TYPES, DOCUMENT_URL_TTL_SECONDS, MAX_DOCUMENT_BYTES } from "./constants";
import {
  DocumentValidationError,
  sanitizeOriginalFilename,
  verifyDocumentBytes,
} from "./content";

const uuidSchema = z.uuid();
const reservationSchema = z.object({
  workId: uuidSchema,
  filename: z.string().min(1).max(1024),
  mimeType: z.enum(DOCUMENT_MIME_TYPES),
  sizeBytes: z.number().int().min(1).max(MAX_DOCUMENT_BYTES),
});

type DocumentClient = SupabaseClient;

type ReserveDocumentRpc = {
  rpc(
    name: "reserve_private_document",
    args: {
      p_work_id: string;
      p_original_filename: string;
      p_mime_type: string;
      p_file_size_bytes: number;
    },
  ): {
    setHeader(name: string, value: string): Promise<{ data: unknown; error: { code?: string; message?: string } | null }>;
  };
};

type ConfirmDocumentRpc = {
  rpc(
    name: "confirm_private_document",
    args: {
      p_work_id: string;
      p_document_id: string;
      p_sha256_hex: string;
      p_mime_type: string;
      p_file_size_bytes: number;
    },
  ): {
    setHeader(name: string, value: string): Promise<{ data: unknown; error: { code?: string; message?: string } | null }>;
  };
};

type DocumentWorkflowRecordRpc = {
  rpc(
    name: "document_workflow_record",
    args: { p_work_id: string; p_document_id: string; p_required_status: "pending" | "ready" },
  ): {
    setHeader(name: string, value: string): Promise<{ data: unknown; error: { code?: string; message?: string } | null }>;
  };
};

type ClaimDocumentUploadRpc = {
  rpc(
    name: "claim_private_document_upload",
    args: { p_work_id: string; p_document_id: string; p_sha256_hex: string },
  ): {
    setHeader(name: string, value: string): Promise<{ data: unknown; error: { code?: string; message?: string } | null }>;
  };
};

type LinkDocumentRpc = {
  rpc(
    name: "link_private_document",
    args: {
      p_work_id: string;
      p_document_id: string;
      p_finance_event_id: string | null;
      p_operation_id: string | null;
      p_payment_id: string | null;
    },
  ): Promise<{ data: unknown; error: { code?: string; message?: string } | null }>;
};

export interface DocumentReservation {
  documentId: string;
  storagePath: string;
  workId: string;
}

export interface DocumentWorkflowResult {
  ok: boolean;
  documentId?: string;
  error?: string;
}

function isSha256(value: string | null): string | null {
  const match = value?.match(/^(?:\\x)?([0-9a-f]{64})$/i);
  return match?.[1]?.toLowerCase() ?? null;
}

function documentVerifierSecret(): string {
  const secret = process.env.CONSTRULINK_DOCUMENT_VERIFIER_SECRET;
  if (!secret || !/^[0-9a-f]{64}$/i.test(secret)) {
    throw new Error("A confirmação segura de comprovantes não está configurada.");
  }
  return secret;
}

/** Creates a pending row and server-derived object path using the owner's session and server credential. */
export async function reserveDocument(
  client: DocumentClient,
  input: unknown,
): Promise<DocumentReservation> {
  const data = reservationSchema.parse(input);
  const { data: auth, error: authError } = await client.auth.getUser();
  if (authError || !auth.user) throw new Error("Sua sessão expirou. Entre novamente.");

  const rpcClient = client as unknown as ReserveDocumentRpc;
  const { data: raw, error } = await rpcClient.rpc("reserve_private_document", {
    p_work_id: data.workId,
    p_original_filename: sanitizeOriginalFilename(data.filename),
    p_mime_type: data.mimeType,
    p_file_size_bytes: data.sizeBytes,
  }).setHeader("x-document-verifier", documentVerifierSecret());
  if (error) throw error;
  const reserved = z.object({ document_id: uuidSchema, storage_path: z.string().min(1) }).parse(raw);
  return { documentId: reserved.document_id, storagePath: reserved.storage_path, workId: data.workId };
}

/** Claims the content hash, uploads once, and confirms the private row transactionally. */
export async function uploadAndConfirmDocument(
  client: DocumentClient,
  input: { workId: string; documentId: string; filename: string; mimeType: string; sizeBytes: number; bytes: Uint8Array },
): Promise<DocumentWorkflowResult> {
  const workId = uuidSchema.parse(input.workId);
  const documentId = uuidSchema.parse(input.documentId);
  const { data: auth, error: authError } = await client.auth.getUser();
  if (authError || !auth.user) return { ok: false, error: "Sua sessão expirou. Entre novamente." };

  const recordRpc = client as unknown as DocumentWorkflowRecordRpc;
  const found = await recordRpc.rpc("document_workflow_record", {
    p_work_id: workId,
    p_document_id: documentId,
    p_required_status: "pending",
  }).setHeader("x-document-verifier", documentVerifierSecret());
  const document = found.error ? null : z.object({
    id: uuidSchema,
    work_id: uuidSchema,
    storage_path: z.string().min(1),
    original_filename: z.string().min(1),
    mime_type: z.enum(DOCUMENT_MIME_TYPES),
    file_size_bytes: z.number().int(),
    status: z.enum(["pending", "ready"]),
    created_by: uuidSchema,
    sha256: z.string().nullable(),
  }).safeParse(found.data).data ?? null;
  if (!document || document.created_by !== auth.user.id) {
    return { ok: false, error: "Comprovante não encontrado ou acesso não autorizado." };
  }

  let verified;
  try {
    if (sanitizeOriginalFilename(input.filename) !== document.original_filename) {
      throw new DocumentValidationError("O arquivo selecionado é diferente da reserva.");
    }
    verified = verifyDocumentBytes(input.bytes, input.mimeType, input.sizeBytes);
    if (
      document.mime_type !== verified.mimeType
      || document.file_size_bytes !== verified.sizeBytes
    ) throw new DocumentValidationError("O arquivo não corresponde aos dados reservados.");
  } catch (error) {
    return {
      ok: false,
      error: error instanceof DocumentValidationError ? error.message : "Não foi possível validar o arquivo.",
    };
  }

  if (document.status === "ready") {
    return isSha256(document.sha256) === verified.sha256Hex
      ? { ok: true, documentId }
      : { ok: false, error: "Este comprovante já foi confirmado com outro conteúdo." };
  }
  if (document.status !== "pending") {
    return { ok: false, error: "Esta reserva não aceita novos arquivos." };
  }

  const verifierSecret = documentVerifierSecret();
  const claimRpc = client as unknown as ClaimDocumentUploadRpc;
  const claim = await claimRpc.rpc("claim_private_document_upload", {
    p_work_id: workId,
    p_document_id: documentId,
    p_sha256_hex: verified.sha256Hex,
  }).setHeader("x-document-verifier", verifierSecret);
  if (claim.error) {
    return { ok: false, error: "Esta reserva já está associada a outro arquivo. Inicie um novo envio." };
  }

  const bucket = client.storage.from("work-documents");
  const uploaded = await bucket.upload(document.storage_path, input.bytes, {
    contentType: verified.mimeType,
    cacheControl: "0",
    upsert: false,
  });
  const confirmRpc = client as unknown as ConfirmDocumentRpc;
  const confirmed = await confirmRpc.rpc("confirm_private_document", {
    p_work_id: workId,
    p_document_id: documentId,
    p_sha256_hex: verified.sha256Hex,
    p_mime_type: verified.mimeType,
    p_file_size_bytes: verified.sizeBytes,
  }).setHeader("x-document-verifier", verifierSecret);
  if (confirmed.error) {
    if (uploaded.error) return { ok: false, error: "Não foi possível enviar o comprovante. Tente novamente com esta reserva." };
    return { ok: false, error: "O arquivo foi enviado, mas a confirmação falhou. Tente novamente." };
  }
  return { ok: true, documentId };
}

/** Associates an already-ready document with one financial record; repeated calls return the same link. */
export async function linkDocument(
  client: DocumentClient,
  input: {
    workId: string;
    documentId: string;
    target: { kind: "finance_event" | "operation" | "payment"; id: string };
  },
): Promise<string> {
  const workId = uuidSchema.parse(input.workId);
  const documentId = uuidSchema.parse(input.documentId);
  const targetId = uuidSchema.parse(input.target.id);
  const { data: auth, error: authError } = await client.auth.getUser();
  if (authError || !auth.user) throw new Error("Sua sessão expirou. Entre novamente.");

  const target = {
    p_finance_event_id: input.target.kind === "finance_event" ? targetId : null,
    p_operation_id: input.target.kind === "operation" ? targetId : null,
    p_payment_id: input.target.kind === "payment" ? targetId : null,
  };
  const rpcClient = client as unknown as LinkDocumentRpc;
  const { data, error } = await rpcClient.rpc("link_private_document", {
    p_work_id: workId,
    p_document_id: documentId,
    ...target,
  });
  if (error) throw error;
  return uuidSchema.parse(data);
}

/** Rechecks owner, work and ready state before issuing a 60-second signed URL. */
export async function getDocumentUrl(
  client: DocumentClient,
  workIdInput: string,
  documentIdInput: string,
): Promise<string> {
  const workId = uuidSchema.parse(workIdInput);
  const documentId = uuidSchema.parse(documentIdInput);
  const { data: auth, error: authError } = await client.auth.getUser();
  if (authError || !auth.user) throw new Error("Sua sessão expirou. Entre novamente.");

  const recordRpc = client as unknown as DocumentWorkflowRecordRpc;
  const found = await recordRpc.rpc("document_workflow_record", {
    p_work_id: workId,
    p_document_id: documentId,
    p_required_status: "ready",
  }).setHeader("x-document-verifier", documentVerifierSecret());
  const document = found.error ? null : z.object({ storage_path: z.string().min(1) }).safeParse(found.data).data ?? null;
  if (!document) throw new Error("Comprovante não encontrado ou acesso não autorizado.");

  const { data, error } = await client.storage.from("work-documents")
    .createSignedUrl(document.storage_path, DOCUMENT_URL_TTL_SECONDS);
  if (error || !data?.signedUrl) throw new Error("Não foi possível abrir o comprovante.");
  return data.signedUrl;
}

