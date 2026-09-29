import { createHash, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Workbook } from "exceljs";
import { getLocalDocumentVerifier, type LocalDocumentVerifier } from "../helpers/local-document-verifier";
import type { Scenario } from "../helpers/scenario";
import { createScenario } from "../helpers/scenario";

const LOCAL_PROJECT_ID = "construlink-local-20260928-a83d";
const sourceMime = "text/csv";

type RpcResult = { data: unknown; error: { code?: string; message?: string } | null };
type ImportRpc = {
  rpc(name: "import_cost_reference_version", args: {
    p_work_id: string;
    p_dataset_id: string | null;
    p_payload: Record<string, unknown>;
  }): { setHeader(name: string, value: string): Promise<RpcResult> };
  rpc(name: "cost_reference_source_record", args: {
    p_work_id: string;
    p_version_id: string;
  }): { setHeader(name: string, value: string): Promise<RpcResult> };
  rpc(name: "list_cost_reference_items", args: {
    p_work_id: string;
    p_version_id: string;
    p_query: string | null;
    p_offset: number;
  }): PromiseLike<RpcResult>;
};
type QueryResult = { data: unknown; error: { code?: string; message?: string } | null; count?: number | null };
type QueryBuilder = PromiseLike<QueryResult> & {
  eq(column: string, value: string): QueryBuilder;
  single(): PromiseLike<QueryResult>;
};
type ReferenceTables = {
  from(table: string): {
    select(columns: string, options?: { count?: "exact"; head?: boolean }): QueryBuilder;
    insert(values: Record<string, unknown>): PromiseLike<QueryResult>;
    update(values: Record<string, unknown>): { eq(column: string, value: string): QueryBuilder };
    delete(): { eq(column: string, value: string): QueryBuilder };
  };
};

function imports(client: SupabaseClient) {
  return client as unknown as ImportRpc;
}

function tables(client: SupabaseClient) {
  return client as unknown as ReferenceTables;
}

function removeLocalReferenceRows(workIds: string[]) {
  if (workIds.some((id) => !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id))) {
    throw new Error("Refusing reference cleanup for an invalid fixture ID.");
  }
  const projectRoot = process.cwd();
  const config = readFileSync(resolve(projectRoot, "supabase/config.toml"), "utf8");
  if (!config.includes(`project_id = "${LOCAL_PROJECT_ID}"`)) {
    throw new Error("Refusing reference cleanup outside the isolated local Supabase project.");
  }
  const ids = workIds.map((id) => `'${id}'::uuid`).join(", ");
  const sql = `do $reference_cleanup$
begin
  alter table public.cost_reference_items disable trigger cost_reference_items_immutable;
  alter table public.cost_reference_versions disable trigger cost_reference_versions_immutable;
  alter table public.cost_reference_datasets disable trigger cost_reference_datasets_immutable;
  delete from public.cost_reference_items where work_id in (${ids});
  delete from public.cost_reference_versions where work_id in (${ids});
  delete from public.cost_reference_datasets where work_id in (${ids});
  alter table public.cost_reference_items enable trigger cost_reference_items_immutable;
  alter table public.cost_reference_versions enable trigger cost_reference_versions_immutable;
  alter table public.cost_reference_datasets enable trigger cost_reference_datasets_immutable;
end
$reference_cleanup$;`;
  try {
    execFileSync(process.execPath, [
      resolve(projectRoot, "node_modules/supabase/dist/supabase.js"),
      "db", "query", sql, "--local", "--workdir", projectRoot, "--output-format", "json",
    ], { cwd: projectRoot, encoding: "utf8", windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
  } catch {
    throw new Error("Could not clean reference rows in the isolated local database.");
  }
}

async function uploadAndImport(input: {
  client: SupabaseClient;
  workId: string;
  userId: string;
  secret: string;
  bytes: Buffer;
  filename: string;
  kind: "sinapi" | "cub";
  datasetName: string;
  datasetId: string | null;
  versionLabel: string;
  sourceTitle: string;
  sourcePublisher: string;
  licenseEvidence: string;
  competence: string;
  regionCode: string;
  desonerated: boolean;
  worksheetName?: string | null;
  items: Array<{ code: string; description: string; unit: string; unitPriceCents: string }>;
  trackedPaths: string[];
}) {
  const extension = input.filename.endsWith(".xlsx") ? "xlsx" : "csv";
  const path = `${input.userId}/${input.workId}/${randomUUID()}.${extension}`;
  const upload = await input.client.storage.from("cost-reference-files").upload(path, input.bytes, {
    contentType: extension === "csv" ? sourceMime : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    cacheControl: "0",
    upsert: false,
  });
  if (upload.error) throw upload.error;
  input.trackedPaths.push(path);

  const payload = {
    kind: input.kind,
    datasetName: input.datasetName,
    versionLabel: input.versionLabel,
    sourceTitle: input.sourceTitle,
    sourcePublisher: input.sourcePublisher,
    licenseEvidence: input.licenseEvidence,
    sourceUrl: null,
    competence: input.competence,
    regionCode: input.regionCode,
    desonerated: input.desonerated,
    filename: input.filename,
    sha256Hex: createHash("sha256").update(input.bytes).digest("hex"),
    worksheetName: input.worksheetName ?? null,
    sourceStoragePath: path,
    sourceSizeBytes: String(input.bytes.byteLength),
    items: input.items,
  };
  const response = await imports(input.client).rpc("import_cost_reference_version", {
    p_work_id: input.workId,
    p_dataset_id: input.datasetId,
    p_payload: payload,
  }).setHeader("x-document-verifier", input.secret);
  return { ...response, path, payload };
}

describe("versioned private cost-reference imports", () => {
  let scenario: Scenario | undefined;
  let verifier: LocalDocumentVerifier | undefined;
  const sourcePaths: string[] = [];

  afterEach(async () => {
    try {
      if (scenario && verifier) {
        removeLocalReferenceRows([scenario.workA, scenario.workB]);
        if (sourcePaths.length > 0) {
          const removed = await verifier.admin.storage.from("cost-reference-files").remove(sourcePaths);
          if (removed.error) throw removed.error;
        }
      }
    } finally {
      if (scenario) await scenario.cleanup();
      scenario = undefined;
      verifier = undefined;
      sourcePaths.length = 0;
    }
  });

  it("imports immutable version snapshots, protects source files and isolates owners", async () => {
    verifier = await getLocalDocumentVerifier();
    scenario = await createScenario();
    const beforeFinance = await scenario.userA.client.from("finance_events")
      .select("id", { count: "exact", head: true }).eq("work_id", scenario.workA);
    expect(beforeFinance.error).toBeNull();

    const firstBytes = Buffer.from("code;description;unit;unit_price\nTEST-001;Fixture local somente para teste;M2;12,34\n", "utf8");
    const first = await uploadAndImport({
      client: scenario.userA.client,
      workId: scenario.workA,
      userId: scenario.userA.id,
      secret: verifier.secret,
      bytes: firstBytes,
      filename: "fixture-2026-08.csv",
      kind: "sinapi",
      datasetName: "SINAPI local fixture",
      datasetId: null,
      versionLabel: "2026-08",
      sourceTitle: "Fixture local sem dados oficiais",
      sourcePublisher: "Teste local",
      licenseEvidence: "Fixture sintética sem dados de terceiros; somente teste local",
      competence: "2026-08",
      regionCode: "SP",
      desonerated: false,
      items: [{ code: "TEST-001", description: "Fixture local somente para teste", unit: "M2", unitPriceCents: "1234" }],
      trackedPaths: sourcePaths,
    });
    expect(first.error).toBeNull();
    if (first.error || !first.data || typeof first.data !== "object") throw new Error("First reference version was not returned.");
    const firstVersion = first.data as { datasetId: string; versionId: string; itemCount: number };
    expect(firstVersion.itemCount).toBe(1);
    expect(JSON.stringify(first.data)).not.toContain(verifier.secret);

    const codeSearch = await imports(scenario.userA.client).rpc("list_cost_reference_items", {
      p_work_id: scenario.workA, p_version_id: firstVersion.versionId, p_query: "test-001", p_offset: 0,
    });
    expect(codeSearch.error).toBeNull();
    expect(codeSearch.data).toEqual([expect.objectContaining({ code: "TEST-001", unit_price_cents: "1234" })]);
    const descriptionSearch = await imports(scenario.userA.client).rpc("list_cost_reference_items", {
      p_work_id: scenario.workA, p_version_id: firstVersion.versionId, p_query: "fixture local", p_offset: 0,
    });
    expect(descriptionSearch.error).toBeNull();
    expect(descriptionSearch.data).toHaveLength(1);

    const directForged = await imports(scenario.userA.client).rpc("import_cost_reference_version", {
      p_work_id: scenario.workA,
      p_dataset_id: firstVersion.datasetId,
      p_payload: first.payload,
    }).setHeader("x-document-verifier", "c".repeat(64));
    expect(directForged.error?.code).toBe("42501");

    const itemQuery = await tables(scenario.userA.client).from("cost_reference_items")
      .select("code,description,unit,unit_price_cents").eq("work_id", scenario.workA).eq("version_id", firstVersion.versionId);
    expect(itemQuery.error).toBeNull();
    expect(itemQuery.data).toEqual([{
      code: "TEST-001",
      description: "Fixture local somente para teste",
      unit: "M2",
      unit_price_cents: 1234,
    }]);
    const exactPrice = await tables(scenario.userA.client).from("cost_reference_items")
      .select("unit_price_cents::text").eq("work_id", scenario.workA).eq("version_id", firstVersion.versionId).single();
    expect(exactPrice.error).toBeNull();
    expect(exactPrice.data).toEqual({ unit_price_cents: "1234" });

    const pathRead = await tables(scenario.userA.client).from("cost_reference_versions")
      .select("source_storage_path").eq("id", firstVersion.versionId).single();
    expect(pathRead.error?.code).toBe("42501");

    const unguardedSourceRecord = await imports(scenario.userA.client).rpc("cost_reference_source_record", {
      p_work_id: scenario.workA,
      p_version_id: firstVersion.versionId,
    }).setHeader("x-document-verifier", "c".repeat(64));
    expect(unguardedSourceRecord.error?.code).toBe("42501");

    const sourceRecord = await imports(scenario.userA.client).rpc("cost_reference_source_record", {
      p_work_id: scenario.workA,
      p_version_id: firstVersion.versionId,
    }).setHeader("x-document-verifier", verifier.secret);
    expect(sourceRecord.error).toBeNull();
    expect(sourceRecord.data).toBe(first.path);
    const signedSource = await scenario.userA.client.storage.from("cost-reference-files").createSignedUrl(first.path, 60);
    expect(signedSource.error).toBeNull();
    if (signedSource.error) throw signedSource.error;
    const downloaded = await fetch(signedSource.data.signedUrl);
    expect(downloaded.ok).toBe(true);
    expect(Buffer.from(await downloaded.arrayBuffer())).toEqual(firstBytes);

    const attemptedLinkedDelete = await scenario.userA.client.storage.from("cost-reference-files").remove([first.path]);
    const retained = await scenario.userA.client.storage.from("cost-reference-files").download(first.path);
    expect(retained.error).toBeNull();
    expect(attemptedLinkedDelete.error).toBeNull();
    expect(attemptedLinkedDelete.data).toEqual([]);

    const secondBytes = Buffer.from("code;description;unit;unit_price\nTEST-001;Fixture local somente para teste;M2;15,00\n", "utf8");
    const second = await uploadAndImport({
      client: scenario.userA.client,
      workId: scenario.workA,
      userId: scenario.userA.id,
      secret: verifier.secret,
      bytes: secondBytes,
      filename: "fixture-2026-09.csv",
      kind: "sinapi",
      datasetName: "SINAPI local fixture",
      datasetId: firstVersion.datasetId,
      versionLabel: "2026-09",
      sourceTitle: "Fixture local sem dados oficiais",
      sourcePublisher: "Teste local",
      licenseEvidence: "Fixture sintética sem dados de terceiros; somente teste local",
      competence: "2026-09",
      regionCode: "SP",
      desonerated: false,
      items: [{ code: "TEST-001", description: "Fixture local somente para teste", unit: "M2", unitPriceCents: "1500" }],
      trackedPaths: sourcePaths,
    });
    expect(second.error).toBeNull();
    if (second.error || !second.data || typeof second.data !== "object") throw new Error("Second reference version was not returned.");
    const secondVersion = second.data as { datasetId: string; versionId: string; itemCount: number };
    expect(secondVersion.datasetId).toBe(firstVersion.datasetId);
    expect(secondVersion.versionId).not.toBe(firstVersion.versionId);

    const duplicateVersion = await imports(scenario.userA.client).rpc("import_cost_reference_version", {
      p_work_id: scenario.workA,
      p_dataset_id: secondVersion.datasetId,
      p_payload: second.payload,
    }).setHeader("x-document-verifier", verifier.secret);
    expect(duplicateVersion.error).toBeNull();
    expect(duplicateVersion.data).toMatchObject({
      datasetId: secondVersion.datasetId,
      versionId: secondVersion.versionId,
      itemCount: secondVersion.itemCount,
      reused: true,
    });
    const duplicateFromDefaultChoice = await imports(scenario.userA.client).rpc("import_cost_reference_version", {
      p_work_id: scenario.workA,
      p_dataset_id: null,
      p_payload: second.payload,
    }).setHeader("x-document-verifier", verifier.secret);
    expect(duplicateFromDefaultChoice.error).toBeNull();
    expect(duplicateFromDefaultChoice.data).toMatchObject({
      datasetId: secondVersion.datasetId,
      versionId: secondVersion.versionId,
      reused: true,
    });
    const storedDuplicates = await tables(scenario.userA.client).from("cost_reference_versions")
      .select("id").eq("work_id", scenario.workA).eq("dataset_id", secondVersion.datasetId);
    expect(storedDuplicates.error).toBeNull();
    expect((storedDuplicates.data as Array<{ id: string }>).map((row) => row.id).sort())
      .toEqual([firstVersion.versionId, secondVersion.versionId].sort());
    const reusedDataset = await tables(scenario.userA.client).from("cost_reference_datasets")
      .select("id").eq("work_id", scenario.workA).eq("name", "SINAPI local fixture");
    expect(reusedDataset.error).toBeNull();
    expect(reusedDataset.data).toHaveLength(1);

    const workbook = new Workbook();
    for (const [name, price] of [["Planilha A", 2200], ["Planilha B", 3300]] as const) {
      const sheet = workbook.addWorksheet(name);
      sheet.addRow(["Código", "Descrição", "Unidade", "Preço unitário"]);
      sheet.addRow(["XLSX-001", "Fixture sintética", "M2", price / 100]);
    }
    const workbookBytes = Buffer.from(await workbook.xlsx.writeBuffer());
    const sheetA = await uploadAndImport({
      client: scenario.userA.client, workId: scenario.workA, userId: scenario.userA.id,
      secret: verifier.secret, bytes: workbookBytes, filename: "fixture-sheets.xlsx",
      kind: "sinapi", datasetName: "SINAPI local fixture", datasetId: firstVersion.datasetId,
      versionLabel: "sheet-a", sourceTitle: "Fixture local sem dados oficiais",
      sourcePublisher: "Teste local", licenseEvidence: "Fixture sintética sem dados de terceiros; somente teste local",
      competence: "2026-10", regionCode: "SP", desonerated: false, worksheetName: "Planilha A",
      items: [{ code: "XLSX-001", description: "Fixture sintética", unit: "M2", unitPriceCents: "2200" }],
      trackedPaths: sourcePaths,
    });
    expect(sheetA.error).toBeNull();
    const sheetB = await uploadAndImport({
      client: scenario.userA.client, workId: scenario.workA, userId: scenario.userA.id,
      secret: verifier.secret, bytes: workbookBytes, filename: "fixture-sheets.xlsx",
      kind: "sinapi", datasetName: "SINAPI local fixture", datasetId: firstVersion.datasetId,
      versionLabel: "sheet-b", sourceTitle: "Fixture local sem dados oficiais",
      sourcePublisher: "Teste local", licenseEvidence: "Fixture sintética sem dados de terceiros; somente teste local",
      competence: "2026-10", regionCode: "SP", desonerated: false, worksheetName: "Planilha B",
      items: [{ code: "XLSX-001", description: "Fixture sintética", unit: "M2", unitPriceCents: "3300" }],
      trackedPaths: sourcePaths,
    });
    expect(sheetB.error).toBeNull();
    expect((sheetB.data as { versionId: string }).versionId).not.toBe((sheetA.data as { versionId: string }).versionId);

    const duplicateSheetA = await uploadAndImport({
      client: scenario.userA.client, workId: scenario.workA, userId: scenario.userA.id,
      secret: verifier.secret, bytes: workbookBytes, filename: "fixture-sheets.xlsx",
      kind: "sinapi", datasetName: "SINAPI local fixture", datasetId: firstVersion.datasetId,
      versionLabel: "sheet-a-retry", sourceTitle: "Fixture local sem dados oficiais",
      sourcePublisher: "Teste local", licenseEvidence: "Fixture sintética sem dados de terceiros; somente teste local",
      competence: "2026-10", regionCode: "SP", desonerated: false, worksheetName: "Planilha A",
      items: [{ code: "XLSX-001", description: "Fixture sintética", unit: "M2", unitPriceCents: "2200" }],
      trackedPaths: sourcePaths,
    });
    expect(duplicateSheetA.error).toBeNull();
    expect(duplicateSheetA.data).toMatchObject({
      versionId: (sheetA.data as { versionId: string }).versionId,
      reused: true,
    });

    const sheetAId = (sheetA.data as { versionId: string }).versionId;
    const sheetBId = (sheetB.data as { versionId: string }).versionId;
    const sheetMetadata = await tables(scenario.userA.client).from("cost_reference_versions")
      .select("id,source_worksheet_name").eq("work_id", scenario.workA);
    expect(sheetMetadata.error).toBeNull();
    expect(sheetMetadata.data).toEqual(expect.arrayContaining([
      { id: sheetAId, source_worksheet_name: "Planilha A" },
      { id: sheetBId, source_worksheet_name: "Planilha B" },
    ]));
    const sheetAItem = await tables(scenario.userA.client).from("cost_reference_items")
      .select("unit_price_cents::text").eq("work_id", scenario.workA).eq("version_id", sheetAId).single();
    const sheetBItem = await tables(scenario.userA.client).from("cost_reference_items")
      .select("unit_price_cents::text").eq("work_id", scenario.workA).eq("version_id", sheetBId).single();
    expect(sheetAItem.data).toEqual({ unit_price_cents: "2200" });
    expect(sheetBItem.data).toEqual({ unit_price_cents: "3300" });

    const firstItemAfterUpdate = await tables(scenario.userA.client).from("cost_reference_items")
      .select("unit_price_cents").eq("work_id", scenario.workA).eq("version_id", firstVersion.versionId).single();
    const secondItem = await tables(scenario.userA.client).from("cost_reference_items")
      .select("unit_price_cents").eq("work_id", scenario.workA).eq("version_id", secondVersion.versionId).single();
    expect(firstItemAfterUpdate.data).toEqual({ unit_price_cents: 1234 });
    expect(secondItem.data).toEqual({ unit_price_cents: 1500 });

    const cubBytes = Buffer.from("code;description;unit;unit_price\nCUB-TEST;Fixture CUB apenas de teste;M2;18,90\n", "utf8");
    const cub = await uploadAndImport({
      client: scenario.userA.client,
      workId: scenario.workA,
      userId: scenario.userA.id,
      secret: verifier.secret,
      bytes: cubBytes,
      filename: "cub-fixture-2026-09.csv",
      kind: "cub",
      datasetName: "CUB SP fornecido pelo usuário",
      datasetId: null,
      versionLabel: "2026-09",
      sourceTitle: "Fixture CUB local sem série oficial",
      sourcePublisher: "Sinduscon informado no teste",
      licenseEvidence: "Fixture sintética sem dados de terceiros; somente teste local",
      competence: "2026-09",
      regionCode: "SP",
      desonerated: false,
      items: [{ code: "CUB-TEST", description: "Fixture CUB apenas de teste", unit: "M2", unitPriceCents: "1890" }],
      trackedPaths: sourcePaths,
    });
    expect(cub.error).toBeNull();
    if (cub.error || !cub.data || typeof cub.data !== "object") throw new Error("User-supplied CUB fixture was not returned.");
    const cubVersion = cub.data as { versionId: string };
    const cubMetadata = await tables(scenario.userA.client).from("cost_reference_versions")
      .select("kind,source_origin,region_code,competence,license_evidence").eq("id", cubVersion.versionId).single();
    expect(cubMetadata.error).toBeNull();
    expect(cubMetadata.data).toEqual({
      kind: "cub",
      source_origin: "user_uploaded",
      region_code: "SP",
      competence: "2026-09-01",
      license_evidence: "Fixture sintética sem dados de terceiros; somente teste local",
    });

    const directVersionUpdate = await tables(scenario.userA.client).from("cost_reference_versions")
      .update({ source_title: "Alteração forjada" }).eq("id", firstVersion.versionId);
    expect(directVersionUpdate.error?.code).toBe("42501");
    const directItemInsert = await tables(scenario.userA.client).from("cost_reference_items").insert({
      work_id: scenario.workA,
      version_id: firstVersion.versionId,
      code: "FORGED",
      description: "Registro forjado",
      unit: "M2",
      unit_price_cents: "999999",
      created_by: scenario.userA.id,
    });
    expect(directItemInsert.error?.code).toBe("42501");

    const foreignRows = await tables(scenario.userB.client).from("cost_reference_versions")
      .select("id").eq("work_id", scenario.workA);
    expect(foreignRows.error).toBeNull();
    expect(foreignRows.data).toEqual([]);
    const foreignItemSearch = await imports(scenario.userB.client).rpc("list_cost_reference_items", {
      p_work_id: scenario.workA, p_version_id: firstVersion.versionId, p_query: "TEST-001", p_offset: 0,
    });
    expect(foreignItemSearch.error).toBeNull();
    expect(foreignItemSearch.data).toEqual([]);
    const foreignImport = await imports(scenario.userB.client).rpc("import_cost_reference_version", {
      p_work_id: scenario.workA,
      p_dataset_id: firstVersion.datasetId,
      p_payload: first.payload,
    }).setHeader("x-document-verifier", verifier.secret);
    expect(foreignImport.error?.code).toBe("42501");

    const orphanPath = `${scenario.userA.id}/${scenario.workA}/${randomUUID()}.csv`;
    const orphanUpload = await scenario.userA.client.storage.from("cost-reference-files").upload(
      orphanPath, Buffer.from("arquivo órfão de teste", "utf8"), { contentType: sourceMime, upsert: false },
    );
    expect(orphanUpload.error).toBeNull();
    if (orphanUpload.error) throw orphanUpload.error;
    const orphanDelete = await scenario.userA.client.storage.from("cost-reference-files").remove([orphanPath]);
    expect(orphanDelete.error).toBeNull();
    const orphanDownload = await scenario.userA.client.storage.from("cost-reference-files").download(orphanPath);
    expect(orphanDownload.error).not.toBeNull();

    const afterFinance = await scenario.userA.client.from("finance_events")
      .select("id", { count: "exact", head: true }).eq("work_id", scenario.workA);
    expect(afterFinance.error).toBeNull();
    expect(afterFinance.count).toBe(beforeFinance.count);
  });
});
