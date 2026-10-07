import { afterEach, beforeAll, describe, expect, it } from "vitest";
import type { Scenario } from "../helpers/scenario";
import { createScenario } from "../helpers/scenario";
import { MAX_DOCUMENT_BYTES } from "../../src/modules/documents/constants";
import { verifyDocumentBytes } from "../../src/modules/documents/content";
import { getDocumentUrl, reserveDocument, uploadAndConfirmDocument } from "../../src/modules/documents/workflows";
import { getLocalDocumentVerifier } from "../helpers/local-document-verifier";

const validPdf = Buffer.from("%PDF-1.7\nConstrulink comprovante de teste\n%%EOF\n", "utf8");

function completeJpeg() {
  return Buffer.from("ffd8ffc0000b080001000101011100ffda0008010100003f001122ffd9", "hex");
}

function pngChunk(type: string, data: Buffer) {
  const chunk = Buffer.alloc(12 + data.byteLength);
  chunk.writeUInt32BE(data.byteLength, 0);
  chunk.write(type, 4, "ascii");
  data.copy(chunk, 8);
  return chunk;
}

function completePng() {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(1, 0);
  header.writeUInt32BE(1, 4);
  header[8] = 8;
  header[9] = 2;
  const end = Buffer.alloc(12);
  end.write("IEND", 4, "ascii");
  return Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), pngChunk("IHDR", header), pngChunk("IDAT", Buffer.from([0])), end]);
}

function completeWebp() {
  const bytes = Buffer.alloc(22);
  bytes.write("RIFF", 0, "ascii");
  bytes.writeUInt32LE(bytes.byteLength - 8, 4);
  bytes.write("WEBP", 8, "ascii");
  bytes.write("VP8 ", 12, "ascii");
  bytes.writeUInt32LE(1, 16);
  bytes[20] = 0;
  return bytes;
}

describe("private document workflow", () => {
  let scenario: Scenario | undefined;

  beforeAll(async () => {
    const verifier = await getLocalDocumentVerifier();
    process.env.CONSTRULINK_DOCUMENT_VERIFIER_SECRET = verifier.secret;
  });

  afterEach(async () => {
    if (scenario) await scenario.cleanup();
    scenario = undefined;
  });

  it("validates file signature, completeness, byte count and hash without Storage", () => {
    const result = verifyDocumentBytes(validPdf, "application/pdf", validPdf.byteLength);
    expect(result.sha256Hex).toMatch(/^[0-9a-f]{64}$/);
    expect(() => verifyDocumentBytes(validPdf, "image/jpeg", validPdf.byteLength)).toThrow(/não corresponde/);
    const incomplete = Buffer.from("%PDF-1.7\nsem marcador");
    expect(() => verifyDocumentBytes(incomplete, "application/pdf", incomplete.byteLength)).toThrow(/incompleto/);
    expect(() => verifyDocumentBytes(Buffer.alloc(MAX_DOCUMENT_BYTES + 1), "application/pdf", MAX_DOCUMENT_BYTES + 1)).toThrow(/15 MiB/);
    for (const [bytes, mimeType] of [
      [completeJpeg(), "image/jpeg"],
      [completePng(), "image/png"],
      [completeWebp(), "image/webp"],
    ] as const) {
      expect(verifyDocumentBytes(bytes, mimeType, bytes.byteLength).mimeType).toBe(mimeType);
    }
  });

  it("reserves, uploads, verifies, confirms and signs an owner-only receipt", async () => {
    scenario = await createScenario();
    const reserved = await reserveDocument(scenario.userA.client, {
      workId: scenario.workA,
      filename: "comprovante.pdf",
      mimeType: "application/pdf",
      sizeBytes: validPdf.byteLength,
    });
    scenario.registerDocument(reserved.documentId);
    scenario.registerStorageObject(reserved.storagePath);

    const exposedPath = await scenario.userA.client.from("documents")
      .select("storage_path")
      .eq("id", reserved.documentId)
      .maybeSingle();
    expect(exposedPath.error?.code).toBe("42501");
    const directReservation = await scenario.userA.client.rpc("reserve_private_document", {
      p_work_id: scenario.workA,
      p_original_filename: "reserva-direta.pdf",
      p_mime_type: "application/pdf",
      p_file_size_bytes: validPdf.byteLength,
    });
    expect(directReservation.error?.code).toBe("42501");
    const directClaim = await scenario.userA.client.rpc("claim_private_document_upload", {
      p_work_id: scenario.workA,
      p_document_id: reserved.documentId,
      p_sha256_hex: "a".repeat(64),
    });
    expect(directClaim.error?.code).toBe("42501");
    const invalidVerifierClaim = await scenario.userA.client.rpc("claim_private_document_upload", {
      p_work_id: scenario.workA,
      p_document_id: reserved.documentId,
      p_sha256_hex: "a".repeat(64),
    }).setHeader("x-document-verifier", "c".repeat(64));
    expect(invalidVerifierClaim.error?.code).toBe("42501");
    const forgedConfirmation = await scenario.userA.client.rpc("confirm_private_document", {
      p_work_id: scenario.workA,
      p_document_id: reserved.documentId,
      p_sha256_hex: "a".repeat(64),
      p_mime_type: "application/pdf",
      p_file_size_bytes: validPdf.byteLength,
    });
    expect(forgedConfirmation.error?.code).toBe("42501");

    const pendingDownload = await scenario.userA.client.storage.from("work-documents").download(reserved.storagePath);
    expect(pendingDownload.error).not.toBeNull();

    const uploaded = await uploadAndConfirmDocument(scenario.userA.client, {
      workId: reserved.workId,
      documentId: reserved.documentId,
      filename: "comprovante.pdf",
      mimeType: "application/pdf",
      sizeBytes: validPdf.byteLength,
      bytes: validPdf,
    });
    expect(uploaded).toEqual({ ok: true, documentId: reserved.documentId });

    const stored = await scenario.userA.client.from("documents")
      .select("status, sha256")
      .eq("id", reserved.documentId)
      .single();
    expect(stored.error).toBeNull();
    if (!stored.data) throw new Error("Confirmed document row disappeared.");
    expect(stored.data.status).toBe("ready");
    expect(stored.data.sha256).toMatch(/^\\x[0-9a-f]{64}$/i);
    const unlinked = await scenario.userA.client.from("document_links")
      .select("id", { count: "exact", head: true })
      .eq("document_id", reserved.documentId);
    expect(unlinked.count).toBe(0);

    const ownerUrl = await getDocumentUrl(scenario.userA.client, scenario.workA, reserved.documentId);
    expect(ownerUrl).toContain("/object/sign/work-documents/");
    const ownerResponse = await fetch(ownerUrl);
    expect(ownerResponse.ok).toBe(true);
    expect(Buffer.from(await ownerResponse.arrayBuffer())).toEqual(validPdf);

    const foreignDownload = await scenario.userB.client.storage.from("work-documents").download(reserved.storagePath);
    expect(foreignDownload.error).not.toBeNull();
    await expect(getDocumentUrl(scenario.userB.client, scenario.workA, reserved.documentId)).rejects.toThrow();

    const publicUrl = scenario.userA.client.storage.from("work-documents").getPublicUrl(reserved.storagePath).data.publicUrl;
    expect((await fetch(publicUrl)).ok).toBe(false);
  });

  it("rejects forged, mismatched, oversized and incomplete files without confirming a document", async () => {
    scenario = await createScenario();
    const fake = Buffer.from("<html>fake pdf</html>");
    const incomplete = Buffer.from("%PDF-1.7\nsem marcador");
    expect(() => verifyDocumentBytes(fake, "application/pdf", fake.byteLength)).toThrow(/PDF, JPEG, PNG ou WebP/);
    expect(() => verifyDocumentBytes(incomplete, "application/pdf", incomplete.byteLength)).toThrow(/incompleto|danificado/);
    expect(() => verifyDocumentBytes(Buffer.alloc(MAX_DOCUMENT_BYTES + 1), "application/pdf", MAX_DOCUMENT_BYTES + 1)).toThrow(/15 MiB/);

    const reservation = await reserveDocument(scenario.userA.client, {
      workId: scenario.workA,
      filename: "comprovante.pdf",
      mimeType: "application/pdf",
      sizeBytes: validPdf.byteLength,
    });
    scenario.registerDocument(reservation.documentId);

    const forged = await uploadAndConfirmDocument(scenario.userA.client, {
      workId: scenario.workA,
      documentId: reservation.documentId,
      filename: "comprovante.pdf",
      mimeType: "application/pdf",
      sizeBytes: validPdf.byteLength,
      bytes: fake,
    });
    expect(forged.ok).toBe(false);

    const wrongMime = await uploadAndConfirmDocument(scenario.userA.client, {
      workId: scenario.workA,
      documentId: reservation.documentId,
      filename: "comprovante.pdf",
      mimeType: "image/jpeg",
      sizeBytes: validPdf.byteLength,
      bytes: validPdf,
    });
    expect(wrongMime.ok).toBe(false);

    const stillPending = await scenario.userA.client.from("documents").select("status").eq("id", reservation.documentId).single();
    expect(stillPending.data?.status).toBe("pending");
    const retry = await uploadAndConfirmDocument(scenario.userA.client, {
      workId: scenario.workA,
      documentId: reservation.documentId,
      filename: "comprovante.pdf",
      mimeType: "application/pdf",
      sizeBytes: validPdf.byteLength,
      bytes: validPdf,
    });
    expect(retry.ok).toBe(true);
    scenario.registerStorageObject(reservation.storagePath);
  });

  it("recognizes only complete supported container signatures and blocks direct path inserts", async () => {
    scenario = await createScenario();
    const directInsert = await scenario.userA.client.from("documents").insert({
      work_id: scenario.workA,
      storage_path: `${scenario.userA.id}/${scenario.workA}/${crypto.randomUUID()}/${crypto.randomUUID()}`,
      original_filename: "path escolhido pelo cliente.pdf",
      mime_type: "application/pdf",
      file_size_bytes: validPdf.byteLength,
      status: "pending",
    });
    expect(directInsert.error?.code).toBe("42501");

    const oversize = await reserveDocument(scenario.userA.client, {
      workId: scenario.workA,
      filename: "grande.pdf",
      mimeType: "application/pdf",
      sizeBytes: MAX_DOCUMENT_BYTES + 1,
    }).catch((error: unknown) => error);
    expect(oversize).toBeInstanceOf(Error);
  });

  it("retries a confirmed upload idempotently and rejects foreign or mismatched work IDs", async () => {
    scenario = await createScenario();
    const reservation = await reserveDocument(scenario.userA.client, {
      workId: scenario.workA,
      filename: "comprovante.pdf",
      mimeType: "application/pdf",
      sizeBytes: validPdf.byteLength,
    });
    scenario.registerDocument(reservation.documentId);
    scenario.registerStorageObject(reservation.storagePath);

    const request = {
      workId: scenario.workA,
      documentId: reservation.documentId,
      filename: "comprovante.pdf",
      mimeType: "application/pdf",
      sizeBytes: validPdf.byteLength,
      bytes: validPdf,
    };
    expect((await uploadAndConfirmDocument(scenario.userA.client, request)).ok).toBe(true);
    expect(await uploadAndConfirmDocument(scenario.userA.client, request)).toEqual({ ok: true, documentId: reservation.documentId });

    const crossWork = await uploadAndConfirmDocument(scenario.userA.client, { ...request, workId: scenario.workB });
    expect(crossWork.ok).toBe(false);
    const foreignRpc = await scenario.userB.client.rpc("confirm_private_document", {
      p_work_id: scenario.workA,
      p_document_id: reservation.documentId,
      p_sha256_hex: "a".repeat(64),
      p_mime_type: "application/pdf",
      p_file_size_bytes: validPdf.byteLength,
    });
    expect(foreignRpc.error?.code).toBe("42501");

    const count = await scenario.userA.client.from("documents").select("id", { count: "exact", head: true }).eq("work_id", scenario.workA);
    expect(count.count).toBe(1);
  });

  it("finishes a same-content retry after the object arrived but confirmation response was lost", async () => {
    scenario = await createScenario();
    const reservation = await reserveDocument(scenario.userA.client, {
      workId: scenario.workA,
      filename: "comprovante.pdf",
      mimeType: "application/pdf",
      sizeBytes: validPdf.byteLength,
    });
    scenario.registerDocument(reservation.documentId);
    scenario.registerStorageObject(reservation.storagePath);

    const verifier = process.env.CONSTRULINK_DOCUMENT_VERIFIER_SECRET;
    if (!verifier) throw new Error("The local integration document verifier was not initialized.");
    const hash = verifyDocumentBytes(validPdf, "application/pdf", validPdf.byteLength).sha256Hex;
    const claimed = await scenario.userA.client.rpc("claim_private_document_upload", {
      p_work_id: scenario.workA,
      p_document_id: reservation.documentId,
      p_sha256_hex: hash,
    }).setHeader("x-document-verifier", verifier);
    expect(claimed.error).toBeNull();

    const differentPdf = Buffer.from(validPdf);
    differentPdf[10] = (differentPdf[10] ?? 0) ^ 1;
    const differentHash = verifyDocumentBytes(differentPdf, "application/pdf", differentPdf.byteLength).sha256Hex;
    const conflictingClaim = await scenario.userA.client.rpc("claim_private_document_upload", {
      p_work_id: scenario.workA,
      p_document_id: reservation.documentId,
      p_sha256_hex: differentHash,
    }).setHeader("x-document-verifier", verifier);
    expect(conflictingClaim.error?.code).toBe("23514");

    const upload = await scenario.userA.client.storage.from("work-documents").upload(reservation.storagePath, validPdf, {
      contentType: "application/pdf",
      cacheControl: "0",
      upsert: false,
    });
    expect(upload.error).toBeNull();
    const retry = await uploadAndConfirmDocument(scenario.userA.client, {
      workId: scenario.workA,
      documentId: reservation.documentId,
      filename: "comprovante.pdf",
      mimeType: "application/pdf",
      sizeBytes: validPdf.byteLength,
      bytes: validPdf,
    });
    expect(retry).toEqual({ ok: true, documentId: reservation.documentId });
    const ready = await scenario.userA.client.from("documents")
      .select("status, sha256")
      .eq("id", reservation.documentId)
      .single();
    expect(ready.data?.status).toBe("ready");
    expect(ready.data?.sha256).toBe(`\\x${hash}`);
  });
});
