import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Scenario } from "../helpers/scenario";
import { createScenario } from "../helpers/scenario";
import { getLocalDocumentVerifier } from "../helpers/local-document-verifier";
import { reserveDocument, uploadAndConfirmDocument } from "../../src/modules/documents/workflows";

describe("authenticated work isolation over the Supabase Data API", () => {
  let scenario: Scenario;

  beforeAll(async () => {
    const verifier = await getLocalDocumentVerifier();
    process.env.CONSTRULINK_DOCUMENT_VERIFIER_SECRET = verifier.secret;
    scenario = await createScenario();
  });

  afterAll(async () => {
    if (scenario) await scenario.cleanup();
  });

  it("allows each authenticated owner to read their own work only", async () => {
    const ownA = await scenario.userA.client.from("works").select("id");
    const foreignA = await scenario.userA.client.from("works").select("id").eq("id", scenario.workB);
    const ownB = await scenario.userB.client.from("works").select("id");
    const foreignB = await scenario.userB.client.from("works").select("id").eq("id", scenario.workA);

    expect(ownA.error).toBeNull();
    expect(ownA.data?.map(({ id }) => id)).toEqual([scenario.workA]);
    expect(foreignA.error).toBeNull();
    expect(foreignA.data).toEqual([]);
    expect(ownB.error).toBeNull();
    expect(ownB.data?.map(({ id }) => id)).toEqual([scenario.workB]);
    expect(foreignB.error).toBeNull();
    expect(foreignB.data).toEqual([]);
  });

  it("rejects cross-work writes and direct financial mutations", async () => {
    const foreignStage = await scenario.userB.client.from("stages").insert({
      work_id: scenario.workA,
      name: "Tentativa de acesso cruzado",
      sort_order: 1,
    });
    expect(foreignStage.error?.code).toBe("42501");

    const financialWrite = await scenario.userB.client.from("finance_events").insert({
      work_id: scenario.workA,
      type: "record_expense",
      occurred_on: "2026-09-28",
      reason: "unauthorized integration fixture",
      idempotency_key: crypto.randomUUID(),
      command_version: 1,
    });
    expect(financialWrite.error?.code).toBe("42501");
  });

  it("keeps public signup closed while existing email users can authenticate", async () => {
    const { data, error } = await scenario.publicClient.auth.signUp({
      email: `signup-${crypto.randomUUID()}@example.test`,
      password: `${crypto.randomUUID()}aA1!`,
    });

    expect(error).not.toBeNull();
    expect(data.user).toBeNull();
  });

  it("enforces the minimum password length through the authenticated Auth API", async () => {
    const { error } = await scenario.userA.client.auth.updateUser({ password: "short-pass" });

    expect(error).not.toBeNull();
    expect(error?.message.toLowerCase()).toContain("password");

    const minimumLength = await scenario.userA.client.auth.updateUser({ password: "Valid-Pass1!" });
    expect(minimumLength.error).toBeNull();
  });

  it("permits private upload only from a pending owned document and reads only ready owner files", async () => {
    const bytes = Buffer.from("%PDF-1.7\nConstrulink private storage test\n%%EOF\n", "utf8");
    const reserved = await reserveDocument(scenario.userA.client, {
      workId: scenario.workA,
      filename: "comprovante-teste.pdf",
      mimeType: "application/pdf",
      sizeBytes: bytes.byteLength,
    });
    const documentId = reserved.documentId;
    const objectPath = reserved.storagePath;
    scenario.registerDocument(documentId);
    const directReady = await scenario.userA.client.from("documents")
      .update({ status: "ready", sha256: "\\x" + "a".repeat(64) })
      .eq("id", documentId);
    expect(directReady.error?.code).toBe("42501");

    const hiddenWhilePending = await scenario.userA.client.storage.from("work-documents").download(objectPath);
    expect(hiddenWhilePending.error).not.toBeNull();

    const uploaded = await uploadAndConfirmDocument(scenario.userA.client, {
      workId: scenario.workA,
      documentId,
      filename: "comprovante-teste.pdf",
      mimeType: "application/pdf",
      sizeBytes: bytes.byteLength,
      bytes,
    });
    expect(uploaded).toEqual({ ok: true, documentId });
    scenario.registerStorageObject(objectPath);
    const ownerDownload = await scenario.userA.client.storage.from("work-documents").download(objectPath);
    expect(ownerDownload.error).toBeNull();
    expect(Buffer.from(await ownerDownload.data!.arrayBuffer())).toEqual(bytes);

    const foreignDownload = await scenario.userB.client.storage.from("work-documents").download(objectPath);
    expect(foreignDownload.error).not.toBeNull();
    const foreignMetadata = await scenario.userB.client.from("documents").select("id").eq("id", documentId);
    expect(foreignMetadata.error).toBeNull();
    expect(foreignMetadata.data).toEqual([]);
  });

  it("rejects cross-owner and anonymous calls to the financial command", async () => {
    const command = {
      p_work_id: scenario.workA,
      p_key: crypto.randomUUID(),
      p_command: { version: 1, type: "confirm_commitment", occurredOn: "2026-09-28", items: [] },
    };
    const crossOwner = await scenario.userB.client.rpc("execute_financial_command", command);
    const anonymous = await scenario.publicClient.rpc("execute_financial_command", command);

    expect(crossOwner.error?.code).toBe("42501");
    expect(anonymous.error?.code).toBe("42501");
  });
});
