import { afterEach, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { documentLibrarySettingsSnapshotSchema, documentLibrarySnapshotSchema } from "../../src/modules/documents/library-schemas";
import { reserveDocument, uploadAndConfirmDocument } from "../../src/modules/documents/workflows";
import { getLocalDocumentVerifier } from "../helpers/local-document-verifier";
import type { Scenario } from "../helpers/scenario";
import { createScenario } from "../helpers/scenario";

const LOCAL_PROJECT_ID = "construlink-local-20260928-a83d";

type Result = { data: unknown; error: { code?: string; message?: string } | null };
type RpcClient = { rpc(name: string, args: Record<string, unknown>): Promise<Result> };
type CleanupClient = {
  from(table: "document_library_versions" | "document_library_items"): {
    delete(): { in(column: "work_id", value: string[]): Promise<Result> };
  };
};

function rpc(client: SupabaseClient, name: string, args: Record<string, unknown>) {
  return (client as unknown as RpcClient).rpc(name, args);
}

function localAdminClient(): SupabaseClient {
  const root = process.cwd();
  if (!readFileSync(resolve(root, "supabase/config.toml"), "utf8").includes(`project_id = "${LOCAL_PROJECT_ID}"`)) {
    throw new Error("Refusing document-library admin access outside the isolated local project.");
  }
  const status = execFileSync(process.execPath, [
    resolve(root, "node_modules/supabase/dist/supabase.js"), "status", "--workdir", root, "--output", "env",
  ], { cwd: root, encoding: "utf8", windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
  const values = new Map<string, string>();
  for (const line of status.split(/\r?\n/)) {
    const match = line.trim().match(/^(?:export\s+)?([A-Z][A-Z0-9_]*)=(.*)$/);
    if (!match) continue;
    let value = match[2].trim();
    if (value.startsWith('"') && value.endsWith('"')) value = JSON.parse(value) as string;
    else if (value.startsWith("'") && value.endsWith("'")) value = value.slice(1, -1);
    values.set(match[1], value);
  }
  const url = values.get("API_URL") ?? "";
  const parsed = new URL(url);
  const secretKey = values.get("SECRET_KEY") ?? values.get("SERVICE_ROLE_KEY") ?? "";
  if (parsed.protocol !== "http:" || parsed.hostname !== "127.0.0.1" || parsed.port !== "56321" || !secretKey) {
    throw new Error("Refusing document-library admin access outside isolated loopback Supabase.");
  }
  return createClient(url, secretKey, { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } });
}

async function addReadyDocument(scenario: Scenario, filename: string, bytes: Buffer): Promise<string> {
  const verifier = await getLocalDocumentVerifier();
  process.env.CONSTRULINK_DOCUMENT_VERIFIER_SECRET = verifier.secret;
  const reserved = await reserveDocument(scenario.userA.client, {
    workId: scenario.workA,
    filename,
    mimeType: "application/pdf",
    sizeBytes: bytes.byteLength,
  });
  scenario.registerDocument(reserved.documentId);
  const uploaded = await uploadAndConfirmDocument(scenario.userA.client, {
    workId: scenario.workA,
    documentId: reserved.documentId,
    filename,
    mimeType: "application/pdf",
    sizeBytes: bytes.byteLength,
    bytes,
  });
  expect(uploaded).toEqual({ ok: true, documentId: reserved.documentId });
  return reserved.documentId;
}

async function clearLibraryFixtures(admin: SupabaseClient, workIds: string[]) {
  const cleanup = admin as unknown as CleanupClient;
  for (const table of ["document_library_versions", "document_library_items"] as const) {
    const { error } = await cleanup.from(table).delete().in("work_id", workIds);
    if (error) throw error;
  }
}

async function clearLibraryStorageFixtures(admin: SupabaseClient, workIds: string[]) {
  const { data: documents, error } = await admin.from("documents").select("storage_path").in("work_id", workIds);
  if (error) throw error;
  const paths = documents.map(({ storage_path }) => storage_path);
  if (paths.length === 0) return;
  const { error: storageError } = await admin.storage.from("work-documents").remove(paths);
  if (storageError) throw storageError;
}

function clearLibraryReferenceFixtures(workIds: string[]) {
  if (workIds.length === 0 || workIds.some((id) => !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id))) {
    throw new Error("Refusing reference cleanup for invalid document-library fixture work IDs.");
  }
  const root = process.cwd();
  if (!readFileSync(resolve(root, "supabase/config.toml"), "utf8").includes(`project_id = "${LOCAL_PROJECT_ID}"`)) {
    throw new Error("Refusing reference cleanup outside the isolated local Construlink project.");
  }
  const ids = workIds.map((id) => `'${id}'::uuid`).join(", ");
  const cleanup = `do $document_library_reference_cleanup$\nbegin\n  delete from public.counterparties where work_id in (${ids});\n  delete from public.environments where work_id in (${ids});\n  delete from public.stages where work_id in (${ids});\nend;\n$document_library_reference_cleanup$;`;
  try {
    execFileSync(process.execPath, [resolve(root, "node_modules/supabase/dist/supabase.js"), "db", "query", cleanup,
      "--local", "--workdir", root, "--output-format", "json"], {
      cwd: root, encoding: "utf8", windowsHide: true, stdio: ["ignore", "pipe", "pipe"],
    });
  } catch {
    throw new Error("Could not clean document-library reference fixtures from the isolated local database.");
  }
}

describe("private document library database workflow", () => {
  let scenario: Scenario | undefined;
  let admin: SupabaseClient | undefined;

  afterEach(async () => {
    if (scenario && admin) {
      const workIds = [scenario.workA, scenario.workB];
      await clearLibraryStorageFixtures(admin, workIds);
      await clearLibraryFixtures(admin, workIds);
      clearLibraryReferenceFixtures(workIds);
    }
    if (scenario) await scenario.cleanup();
    scenario = undefined;
    admin = undefined;
  });

  it("keeps warranty metadata and immutable versions private, ordered, and separate from finance", async () => {
    scenario = await createScenario();
    admin = localAdminClient();
    const before = await scenario.userA.client.from("finance_events")
      .select("id", { count: "exact", head: true }).eq("work_id", scenario.workA);
    expect(before.error).toBeNull();

    const original = await addReadyDocument(scenario, "garantia.pdf", Buffer.from("%PDF-1.7\nGarantia original\n%%EOF\n"));
    const revised = await addReadyDocument(scenario, "garantia-revisada.pdf", Buffer.from("%PDF-1.7\nGarantia revisada\n%%EOF\n"));
    const created = await rpc(scenario.userA.client, "create_document_library_item", {
      p_work_id: scenario.workA,
      p_document_id: original,
      p_title: "Garantia dos metais",
      p_category: "warranty",
      p_description: "Documento do fabricante",
      p_warranty_provider: "Fornecedor exemplo",
      p_warranty_reference: "GAR-123",
      p_warranty_starts_on: "2026-01-01",
      p_warranty_expires_on: "2028-01-01",
      p_version_note: "Versão original",
    });
    expect(created.error).toBeNull();
    expect(typeof created.data).toBe("string");
    const itemId = String(created.data);
    const retriedCreate = await rpc(scenario.userA.client, "create_document_library_item", {
      p_work_id: scenario.workA,
      p_document_id: original,
      p_title: "Garantia dos metais",
      p_category: "warranty",
      p_description: "Documento do fabricante",
      p_warranty_provider: "Fornecedor exemplo",
      p_warranty_reference: "GAR-123",
      p_warranty_starts_on: "2026-01-01",
      p_warranty_expires_on: "2028-01-01",
      p_version_note: "Versão original",
    });
    expect(retriedCreate.error).toBeNull();
    expect(retriedCreate.data).toBe(itemId);

    const appended = await rpc(scenario.userA.client, "append_document_library_version", {
      p_work_id: scenario.workA,
      p_library_item_id: itemId,
      p_document_id: revised,
      p_version_note: "Revisão do fabricante",
    });
    expect(appended.error).toBeNull();
    expect(appended.data).toBe(2);
    const retriedAppend = await rpc(scenario.userA.client, "append_document_library_version", {
      p_work_id: scenario.workA,
      p_library_item_id: itemId,
      p_document_id: revised,
      p_version_note: "Revisão do fabricante",
    });
    expect(retriedAppend.error).toBeNull();
    expect(retriedAppend.data).toBe(2);

    const snapshotResult = await rpc(scenario.userA.client, "document_library_snapshot", { p_work_id: scenario.workA });
    expect(snapshotResult.error).toBeNull();
    const snapshot = documentLibrarySnapshotSchema.parse(snapshotResult.data);
    expect(snapshot).toHaveLength(1);
    expect(snapshot[0]).toMatchObject({ title: "Garantia dos metais", warrantyProvider: "Fornecedor exemplo" });
    expect(snapshot[0]?.versions.map((version) => version.versionNumber)).toEqual([2, 1]);
    expect(snapshot[0]?.versions.map((version) => version.filename)).toEqual(["garantia-revisada.pdf", "garantia.pdf"]);
    expect(JSON.stringify(snapshot)).not.toMatch(/storage_path|sha256/i);

    const foreignSnapshot = await rpc(scenario.userB.client, "document_library_snapshot", { p_work_id: scenario.workA });
    expect(foreignSnapshot.error?.code).toBe("42501");
    const crossWorkDocument = await rpc(scenario.userA.client, "create_document_library_item", {
      p_work_id: scenario.workB,
      p_document_id: original,
      p_title: "Arquivo cruzado",
      p_category: "project",
      p_description: null,
      p_warranty_provider: null,
      p_warranty_reference: null,
      p_warranty_starts_on: null,
      p_warranty_expires_on: null,
      p_version_note: null,
    });
    expect(crossWorkDocument.error?.code).toBe("42501");

    const after = await scenario.userA.client.from("finance_events")
      .select("id", { count: "exact", head: true }).eq("work_id", scenario.workA);
    expect(after.error).toBeNull();
    expect(after.count).toBe(before.count);
  });

  it("rejects invalid warranty ranges and cross-owner item creation", async () => {
    scenario = await createScenario();
    admin = localAdminClient();
    const documentId = await addReadyDocument(scenario, "projeto.pdf", Buffer.from("%PDF-1.7\nProjeto\n%%EOF\n"));
    const invalidWarranty = await rpc(scenario.userA.client, "create_document_library_item", {
      p_work_id: scenario.workA,
      p_document_id: documentId,
      p_title: "Garantia inválida",
      p_category: "warranty",
      p_description: null,
      p_warranty_provider: "Fabricante",
      p_warranty_reference: null,
      p_warranty_starts_on: "2028-01-01",
      p_warranty_expires_on: "2027-01-01",
      p_version_note: null,
    });
    expect(invalidWarranty.error?.code).toBe("22023");

    const foreignWork = await rpc(scenario.userB.client, "create_document_library_item", {
      p_work_id: scenario.workA,
      p_document_id: documentId,
      p_title: "Arquivo alheio",
      p_category: "project",
      p_description: null,
      p_warranty_provider: null,
      p_warranty_reference: null,
      p_warranty_starts_on: null,
      p_warranty_expires_on: null,
      p_version_note: null,
    });
    expect(foreignWork.error?.code).toBe("42501");
  });

  it("stores scoped filters and dates, hides tags across owners, and uses the per-work alert window", async () => {
    scenario = await createScenario();
    admin = localAdminClient();
    const stage = await scenario.userA.client.from("stages")
      .insert({ work_id: scenario.workA, name: "Acabamentos" }).select("id").single();
    const environment = await scenario.userA.client.from("environments")
      .insert({ work_id: scenario.workA, name: "Cozinha" }).select("id").single();
    const counterparty = await scenario.userA.client.from("counterparties")
      .insert({ work_id: scenario.workA, name: "Fornecedor privado" }).select("id").single();
    const foreignStage = await scenario.userB.client.from("stages")
      .insert({ work_id: scenario.workB, name: "Etapa alheia" }).select("id").single();
    if (stage.error || !stage.data || environment.error || !environment.data || counterparty.error || !counterparty.data || foreignStage.error || !foreignStage.data) {
      throw new Error("Could not create document-library reference fixtures.");
    }
    const stageId = stage.data.id;
    const environmentId = environment.data.id;
    const counterpartyId = counterparty.data.id;
    const foreignStageId = foreignStage.data.id;

    const documentId = await addReadyDocument(scenario, "manual-aquecedor.pdf", Buffer.from("%PDF-1.7\nManual\n%%EOF\n"));
    const created = await rpc(scenario.userA.client, "create_document_library_item_with_metadata", {
      p_work_id: scenario.workA,
      p_document_id: documentId,
      p_title: "Manual do aquecedor",
      p_category: "warranty",
      p_description: "Manual e garantia do equipamento",
      p_warranty_provider: "Fornecedor privado",
      p_warranty_reference: "GAR-2026-01",
      p_version_note: null,
      p_stage_id: stageId,
      p_environment_id: environmentId,
      p_counterparty_id: counterpartyId,
      p_tags: ["aquecedor", "manual", "aquecedor"],
      p_effective_on: "2026-09-01",
      p_expires_on: "2027-09-01",
    });
    expect(created.error).toBeNull();

    const snapshotResult = await rpc(scenario.userA.client, "document_library_snapshot", { p_work_id: scenario.workA });
    expect(snapshotResult.error).toBeNull();
    const snapshot = documentLibrarySnapshotSchema.parse(snapshotResult.data);
    expect(snapshot).toContainEqual(expect.objectContaining({
      title: "Manual do aquecedor",
      stageId,
      stageName: "Acabamentos",
      environmentId,
      environmentName: "Cozinha",
      counterpartyId,
      counterpartyName: "Fornecedor privado",
      tags: ["aquecedor", "manual"],
      effectiveOn: "2026-09-01",
      expiresOn: "2027-09-01",
    }));

    const otherOwnerItems = await (scenario.userB.client as unknown as {
      from(table: "document_library_items"): {
        select(columns: "id"): { eq(column: "work_id", value: string): Promise<{ data: { id: string }[] | null; error: { code?: string } | null }> };
      };
    }).from("document_library_items").select("id").eq("work_id", scenario.workA);
    expect(otherOwnerItems.error).toBeNull();
    expect(otherOwnerItems.data).toEqual([]);

    const crossWorkStage = await rpc(scenario.userA.client, "create_document_library_item_with_metadata", {
      p_work_id: scenario.workA,
      p_document_id: await addReadyDocument(scenario, "outro.pdf", Buffer.from("%PDF-1.7\nOutro\n%%EOF\n")),
      p_title: "Referência inválida",
      p_category: "project",
      p_description: null,
      p_warranty_provider: null,
      p_warranty_reference: null,
      p_version_note: null,
      p_stage_id: foreignStageId,
      p_environment_id: null,
      p_counterparty_id: null,
      p_tags: [],
      p_effective_on: null,
      p_expires_on: null,
    });
    expect(crossWorkStage.error?.code).toBe("22023");

    const invalidDates = await rpc(scenario.userA.client, "update_document_library_item_with_metadata", {
      p_work_id: scenario.workA,
      p_library_item_id: String(created.data),
      p_title: "Manual do aquecedor",
      p_category: "warranty",
      p_description: "Manual e garantia do equipamento",
      p_warranty_provider: "Fornecedor privado",
      p_warranty_reference: "GAR-2026-01",
      p_stage_id: stageId,
      p_environment_id: environmentId,
      p_counterparty_id: counterpartyId,
      p_tags: ["manual"],
      p_effective_on: "2027-01-01",
      p_expires_on: "2026-01-01",
    });
    expect(invalidDates.error?.code).toBe("22023");

    const settings = documentLibrarySettingsSnapshotSchema.parse(
      (await rpc(scenario.userA.client, "document_library_settings_snapshot", { p_work_id: scenario.workA })).data,
    );
    expect(settings.warrantyNoticeWindowDays).toBe(30);
    expect(settings.asOfDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const changed = await rpc(scenario.userA.client, "set_document_library_notice_window", {
      p_work_id: scenario.workA,
      p_notice_window_days: 45,
    });
    expect(changed.error).toBeNull();
    expect(changed.data).toBe(45);
    const invalidWindow = await rpc(scenario.userA.client, "set_document_library_notice_window", {
      p_work_id: scenario.workA,
      p_notice_window_days: 366,
    });
    expect(invalidWindow.error?.code).toBe("22023");
    const foreignUpdate = await rpc(scenario.userB.client, "set_document_library_notice_window", {
      p_work_id: scenario.workA,
      p_notice_window_days: 10,
    });
    expect(foreignUpdate.error?.code).toBe("42501");
  });
});
