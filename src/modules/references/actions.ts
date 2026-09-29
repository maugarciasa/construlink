"use server";

import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { logActionError } from "@/lib/log";
import {
  MAX_REFERENCE_CSV_BYTES,
  type ReferenceRowIssue,
} from "./csv";
import { MAX_REFERENCE_XLSX_BYTES, parseReferenceFile } from "./file";
import {
  referenceImportItemsSchema,
  referenceImportMetadataSchema,
} from "./schemas";

const uuidSchema = z.uuid();
const versionResult = z.object({
  datasetId: z.uuid(),
  versionId: z.uuid(),
  itemCount: z.number().int().min(1).max(10_000),
  reused: z.boolean(),
});
const referenceItemsResult = z.array(z.object({
  id: z.uuid(),
  code: z.string(),
  description: z.string(),
  unit: z.string(),
  unit_price_cents: z.string().regex(/^\d+$/),
}));
const datasetsResult = z.array(z.object({
  id: z.uuid(),
  kind: z.enum(["sinapi", "cub"]),
  name: z.string().min(1).max(120),
}));
const versionsResult = z.array(z.object({
  id: z.uuid(),
  dataset_id: z.uuid(),
  kind: z.enum(["sinapi", "cub"]),
  version_label: z.string(),
  source_title: z.string(),
  source_publisher: z.string(),
  license_evidence: z.string(),
  competence: z.string(),
  region_code: z.string(),
  desonerated: z.boolean(),
  source_filename: z.string(),
  source_sha256: z.string(),
  source_worksheet_name: z.string(),
  item_count: z.number().int(),
  imported_at: z.string(),
}));
type RpcError = { code?: string; message?: string } | null;
type ImportRpcClient = {
  rpc(name: "import_cost_reference_version", args: {
    p_work_id: string;
    p_dataset_id: string | null;
    p_payload: Record<string, unknown>;
  }): {
    setHeader(name: string, value: string): Promise<{ data: unknown; error: RpcError }>;
  };
};

type ReadQuery = PromiseLike<{ data: unknown; error: { message?: string } | null }>;
type ReadBuilder = {
  eq(column: string, value: string): ReadBuilder;
  order(column: string, options?: { ascending?: boolean }): ReadBuilder;
  range(from: number, to: number): ReadBuilder;
  single(): ReadQuery;
  then: ReadQuery["then"];
};
type ReadClient = {
  from(table: string): { select(columns: string): ReadBuilder };
  rpc: {
    (name: "cost_reference_source_record", args: { p_work_id: string; p_version_id: string }): {
      setHeader(name: string, value: string): Promise<{ data: unknown; error: RpcError }>;
    };
    (name: "list_cost_reference_items", args: {
      p_work_id: string;
      p_version_id: string;
      p_query: string | null;
      p_offset: number;
    }): PromiseLike<{ data: unknown; error: { message?: string } | null }>;
  };
};

function verifierSecret(): string | null {
  const secret = process.env.CONSTRULINK_DOCUMENT_VERIFIER_SECRET;
  return secret && /^[0-9a-f]{64}$/i.test(secret) ? secret : null;
}

async function requireUser() {
  const client = await createSupabaseServerClient();
  const { data, error } = await client.auth.getUser();
  if (error || !data.user) return { client, user: null };
  return { client, user: data.user };
}

function formText(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

function readMetadata(formData: FormData, file: File) {
  return referenceImportMetadataSchema.safeParse({
    workId: formText(formData, "workId"),
    datasetId: formText(formData, "datasetId"),
    kind: formText(formData, "kind"),
    datasetName: formText(formData, "datasetName"),
    versionLabel: formText(formData, "versionLabel"),
    sourceTitle: formText(formData, "sourceTitle"),
    sourcePublisher: formText(formData, "sourcePublisher"),
    licenseEvidence: formText(formData, "licenseEvidence"),
    sourceUrl: formText(formData, "sourceUrl"),
    competence: formText(formData, "competence"),
    regionCode: formText(formData, "regionCode"),
    desonerated: formText(formData, "desonerated"),
    filename: file.name,
    sha256Hex: formText(formData, "sha256Hex"),
  });
}

function selectedWorksheet(formData: FormData): string | undefined {
  const value = formText(formData, "worksheetName").trim();
  return value || undefined;
}

async function uploadedFile(formData: FormData): Promise<File | null> {
  const value = formData.get("sourceFile");
  if (typeof File === "undefined" || !(value instanceof File) || value.size < 1) return null;
  const limit = /\.csv$/i.test(value.name) ? MAX_REFERENCE_CSV_BYTES : MAX_REFERENCE_XLSX_BYTES;
  return value.size <= limit ? value : null;
}

async function parseUploadedFile(file: File, formData: FormData) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  return {
    bytes,
    parsed: await parseReferenceFile(file.name, bytes, selectedWorksheet(formData), formText(formData, "regionCode")),
  };
}

export type ReferencePreviewActionResult = {
  ok: boolean;
  sha256Hex?: string;
  itemCount: number;
  unpricedRowCount: number;
  sample: Array<{ code: string; description: string; unit: string; unitPriceCents: string }>;
  errors: ReferenceRowIssue[];
  worksheetNames: string[];
  selectedWorksheet?: string;
};

export async function previewCostReferenceAction(formData: FormData): Promise<ReferencePreviewActionResult> {
  const { user } = await requireUser();
  if (!user) {
    return {
      ok: false, itemCount: 0, unpricedRowCount: 0, sample: [],
      errors: [{ row: 1, code: "unsafe_workbook", message: "Sua sessão expirou. Entre novamente." }],
      worksheetNames: [],
    };
  }
  const file = await uploadedFile(formData);
  if (!file) {
    return {
      ok: false, itemCount: 0, unpricedRowCount: 0, sample: [],
      errors: [{ row: 1, code: "file_too_large", message: "Escolha um arquivo CSV ou XLSX dentro do limite de tamanho." }],
      worksheetNames: [],
    };
  }
  try {
    const { bytes, parsed } = await parseUploadedFile(file, formData);
    const sha256Hex = createHash("sha256").update(bytes).digest("hex");
    return {
      ok: parsed.errors.length === 0,
      sha256Hex,
      itemCount: parsed.items.length,
      unpricedRowCount: parsed.unpricedRowCount ?? 0,
      sample: parsed.items.slice(0, 30),
      errors: parsed.errors,
      worksheetNames: parsed.worksheetNames ?? [],
      selectedWorksheet: parsed.selectedWorksheet,
    };
  } catch {
    return {
      ok: false, itemCount: 0, unpricedRowCount: 0, sample: [],
      errors: [{ row: 1, code: "invalid_csv", message: "Não foi possível ler esse arquivo." }],
      worksheetNames: [],
    };
  }
}

function importErrorMessage(code: string | undefined, error?: unknown): string {
  if (code === "23505") return "Já existe uma versão com esse rótulo, competência, UF, desoneração e planilha nesta base.";
  if (code === "42501") return "A obra não está acessível ou a configuração segura de importação está ausente.";
  if (code === "23503") return "O arquivo privado não foi registrado. Tente importar novamente.";
  logActionError("importCostReferenceAction", error ?? { code });
  return "Não foi possível importar a referência. Revise a versão e os dados da fonte.";
}

async function removeOrphanSource(client: Awaited<ReturnType<typeof createSupabaseServerClient>>, path: string) {
  try {
    await client.storage.from("cost-reference-files").remove([path]);
  } catch {
    // The database row is authoritative; any failed cleanup remains private and unlinked.
  }
}

export async function importCostReferenceAction(formData: FormData): Promise<{
  ok: boolean;
  error?: string;
  version?: { datasetId: string; versionId: string; itemCount: number; reused: boolean };
}> {
  const { client, user } = await requireUser();
  if (!user) return { ok: false, error: "Sua sessão expirou. Entre novamente." };
  const secret = verifierSecret();
  if (!secret) return { ok: false, error: "A importação segura não está configurada neste ambiente." };

  const file = await uploadedFile(formData);
  if (!file) return { ok: false, error: "Escolha um arquivo CSV ou XLSX dentro do limite de tamanho." };
  const metadata = readMetadata(formData, file);
  if (!metadata.success) return { ok: false, error: metadata.error.issues[0]?.message ?? "Revise os metadados da fonte." };

  let orphanPath: string | null = null;
  try {
    const { bytes, parsed } = await parseUploadedFile(file, formData);
    if (parsed.errors.length > 0) {
      return { ok: false, error: parsed.errors[0]?.message ?? "Corrija o arquivo antes de importar." };
    }
    const sha256Hex = createHash("sha256").update(bytes).digest("hex");
    if (sha256Hex !== metadata.data.sha256Hex) {
      return { ok: false, error: "O arquivo mudou desde a pré-visualização. Pré-visualize novamente." };
    }
    const items = referenceImportItemsSchema.safeParse(parsed.items);
    if (!items.success) return { ok: false, error: "Os itens mudaram após a validação. Pré-visualize o arquivo novamente." };

    const extension = /\.xlsx$/i.test(file.name) ? "xlsx" : "csv";
    const mimeType = extension === "xlsx"
      ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
      : "text/csv";
    const path = user.id + "/" + metadata.data.workId + "/" + randomUUID() + "." + extension;
    orphanPath = path;
    const uploaded = await client.storage.from("cost-reference-files").upload(path, bytes, {
      contentType: mimeType,
      cacheControl: "0",
      upsert: false,
    });
    if (uploaded.error) {
      await removeOrphanSource(client, path);
      return { ok: false, error: "Não foi possível guardar o arquivo de origem em armazenamento privado." };
    }

    const payload: Record<string, unknown> = {
      kind: metadata.data.kind,
      datasetName: metadata.data.datasetName,
      versionLabel: metadata.data.versionLabel,
      sourceTitle: metadata.data.sourceTitle,
      sourcePublisher: metadata.data.sourcePublisher,
      licenseEvidence: metadata.data.licenseEvidence,
      sourceUrl: metadata.data.sourceUrl,
      competence: metadata.data.competence,
      regionCode: metadata.data.regionCode,
      desonerated: metadata.data.desonerated,
      filename: metadata.data.filename,
      sha256Hex,
      worksheetName: parsed.selectedWorksheet ?? null,
      sourceStoragePath: path,
      sourceSizeBytes: String(bytes.byteLength),
      items: items.data,
    };
    const rpcClient = client as unknown as ImportRpcClient;
    const result = await rpcClient.rpc("import_cost_reference_version", {
      p_work_id: metadata.data.workId,
      p_dataset_id: metadata.data.datasetId,
      p_payload: payload,
    }).setHeader("x-document-verifier", secret);
    if (result.error) {
      await removeOrphanSource(client, path);
      orphanPath = null;
      return { ok: false, error: importErrorMessage(result.error.code, result.error) };
    }
    const version = versionResult.parse(result.data);
    if (version.reused) await removeOrphanSource(client, path);
    orphanPath = null;
    return { ok: true, version };
  } catch (error) {
    if (orphanPath) await removeOrphanSource(client, orphanPath);
    logActionError("importCostReferenceAction", error);
    return { ok: false, error: "Não foi possível validar ou registrar a versão de referência." };
  }
}

export type ReferenceDataset = z.infer<typeof datasetsResult>[number];
export type ReferenceVersion = z.infer<typeof versionsResult>[number];
export type ReferenceItem = Omit<z.infer<typeof referenceItemsResult>[number], "unit_price_cents"> & {
  unitPriceCents: string;
};

export async function listCostReferenceItemsAction(
  workIdInput: string,
  versionIdInput: string,
  offset = 0,
  queryInput = "",
): Promise<{
  ok: boolean;
  items: ReferenceItem[];
  hasMore: boolean;
}> {
  const { client, user } = await requireUser();
  const workId = uuidSchema.safeParse(workIdInput);
  const versionId = uuidSchema.safeParse(versionIdInput);
  const query = queryInput.trim();
  if (!user || !workId.success || !versionId.success || !Number.isInteger(offset) || offset < 0 || offset > 10_000 || query.length > 120) {
    return { ok: false, items: [], hasMore: false };
  }
  try {
    const reader = client as unknown as ReadClient;
    const result = await reader.rpc("list_cost_reference_items", {
      p_work_id: workId.data,
      p_version_id: versionId.data,
      p_query: query || null,
      p_offset: offset,
    });
    if (result.error) return { ok: false, items: [], hasMore: false };
    const rows = referenceItemsResult.parse(result.data);
    return {
      ok: true,
      items: rows.slice(0, 100).map(({ unit_price_cents, ...item }) => ({
        ...item,
        unitPriceCents: String(unit_price_cents),
      })),
      hasMore: rows.length > 100,
    };
  } catch {
    return { ok: false, items: [], hasMore: false };
  }
}

export async function listCostReferenceDataAction(workIdInput: string): Promise<{
  ok: boolean;
  datasets: ReferenceDataset[];
  versions: ReferenceVersion[];
}> {
  const { client, user } = await requireUser();
  const workId = uuidSchema.safeParse(workIdInput);
  if (!user || !workId.success) return { ok: false, datasets: [], versions: [] };
  const reader = client as unknown as ReadClient;
  try {
    const [datasetQuery, versionQuery] = await Promise.all([
      reader.from("cost_reference_datasets").select("id,kind,name")
        .eq("work_id", workId.data).order("created_at", { ascending: true }),
      reader.from("cost_reference_versions").select(
        "id,dataset_id,kind,version_label,source_title,source_publisher,license_evidence,competence,region_code,desonerated,source_filename,source_sha256,source_worksheet_name,item_count,imported_at",
      ).eq("work_id", workId.data).order("imported_at", { ascending: false }),
    ]);
    if (datasetQuery.error || versionQuery.error) return { ok: false, datasets: [], versions: [] };
    return {
      ok: true,
      datasets: datasetsResult.parse(datasetQuery.data),
      versions: versionsResult.parse(versionQuery.data),
    };
  } catch {
    return { ok: false, datasets: [], versions: [] };
  }
}

export async function getCostReferenceSourceUrlAction(workIdInput: string, versionIdInput: string): Promise<string | null> {
  const { client, user } = await requireUser();
  const workId = uuidSchema.safeParse(workIdInput);
  const versionId = uuidSchema.safeParse(versionIdInput);
  const secret = verifierSecret();
  if (!user || !secret || !workId.success || !versionId.success) return null;
  const reader = client as unknown as ReadClient;
  try {
    const result = await reader.rpc("cost_reference_source_record", {
      p_work_id: workId.data,
      p_version_id: versionId.data,
    }).setHeader("x-document-verifier", secret);
    if (result.error) return null;
    const source = z.string().min(1).safeParse(result.data);
    if (!source.success) return null;
    const signed = await client.storage.from("cost-reference-files").createSignedUrl(source.data, 60);
    return signed.error ? null : signed.data.signedUrl;
  } catch {
    return null;
  }
}
