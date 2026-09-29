import { describe, expect, it } from "vitest";
import {
  documentLibrarySnapshotSchema,
  libraryItemMetadataSchema,
  libraryVersionSchema,
} from "../../../src/modules/documents/library-schemas";

const validItem = {
  workId: "21000000-0000-4000-8000-000000000001",
  title: "Garantia dos metais",
  category: "warranty",
  description: "Documentos da garantia do fabricante.",
  warrantyProvider: "Fornecedor exemplo",
  warrantyReference: "GAR-123",
  warrantyStartsOn: "2026-01-01",
  warrantyExpiresOn: "2028-01-01",
  stageId: "",
  environmentId: "",
  counterpartyId: "",
  tags: "",
  effectiveOn: "2026-01-01",
  expiresOn: "2028-01-01",
};

describe("document library schemas", () => {
  it("accepts a private item with warranty metadata and normalizes text", () => {
    const parsed = libraryItemMetadataSchema.parse({ ...validItem, title: "  Garantia dos metais  " });
    expect(parsed.title).toBe("Garantia dos metais");
    expect(parsed.warrantyExpiresOn).toBe("2028-01-01");
  });

  it("rejects warranty dates where expiration precedes the start date", () => {
    expect(libraryItemMetadataSchema.safeParse({
      ...validItem,
      warrantyStartsOn: "2028-01-01",
      warrantyExpiresOn: "2027-01-01",
    }).success).toBe(false);
  });

  it("does not allow warranty fields on unrelated categories", () => {
    expect(libraryItemMetadataSchema.safeParse({ ...validItem, category: "project" }).success).toBe(false);
  });

  it("accepts optional version notes but rejects oversized notes", () => {
    expect(libraryVersionSchema.parse({ workId: validItem.workId, versionNote: "Projeto revisado" }).versionNote).toBe("Projeto revisado");
    expect(libraryVersionSchema.safeParse({ workId: validItem.workId, versionNote: "x".repeat(501) }).success).toBe(false);
  });

  it("rejects snapshot fields that could expose private storage details", () => {
    const version = {
      id: "31000000-0000-4000-8000-000000000001",
      documentId: "32000000-0000-4000-8000-000000000001",
      versionNumber: 1,
      versionNote: null,
      createdAt: "2026-01-01T12:00:00+00:00",
      filename: "garantia.pdf",
      mimeType: "application/pdf",
      sizeBytes: 20,
      documentCreatedAt: "2026-01-01T12:00:00+00:00",
    };
    const item = {
      id: "33000000-0000-4000-8000-000000000001",
      title: "Garantia",
      category: "warranty",
      description: null,
      warrantyProvider: null,
      warrantyReference: null,
      warrantyStartsOn: null,
      warrantyExpiresOn: null,
      stageId: null,
      stageName: null,
      environmentId: null,
      environmentName: null,
      counterpartyId: null,
      counterpartyName: null,
      tags: [],
      effectiveOn: null,
      expiresOn: null,
      createdAt: "2026-01-01T12:00:00+00:00",
      updatedAt: "2026-01-01T12:00:00+00:00",
      versions: [version],
    };
    expect(documentLibrarySnapshotSchema.safeParse([item]).success).toBe(true);
    expect(documentLibrarySnapshotSchema.safeParse([{
      ...item,
      versions: [{ ...version, storage_path: "owner/work/document/random" }],
    }]).success).toBe(false);
  });
});
