import { describe, expect, it } from "vitest";
import { exportableAttachments, publicExportPayload } from "../../src/modules/exports/attachments";

const documentId = "20000000-0000-4000-8000-000000000001";
const payload = {
  schemaVersion: 1 as const,
  workId: "10000000-0000-4000-8000-000000000001",
  exportedAt: "2026-09-28T12:00:00Z",
  tables: {
    documents: {
      columns: ["id", "status", "original_filename", "mime_type", "file_size_bytes", "sha256"],
      numericColumns: ["file_size_bytes"],
      rows: [{
        id: documentId,
        status: "ready",
        original_filename: "../recibo.pdf",
        mime_type: "application/pdf",
        file_size_bytes: "250",
        sha256: "a".repeat(64),
      }],
    },
  },
};

describe("export attachments", () => {
  it("includes ready attachments without requiring private storage paths", () => {
    const attachments = exportableAttachments(payload);
    expect(attachments).toEqual([{
      id: documentId,
      archivePath: `attachments/${documentId}_.._recibo.pdf`,
      filename: ".._recibo.pdf",
      mimeType: "application/pdf",
      sizeBytes: 250,
      sha256: "a".repeat(64),
    }]);
    const exported = publicExportPayload(payload);
    expect(exported.tables.documents?.columns).not.toContain("storage_path");
    expect(exported.tables.documents?.rows[0]).not.toHaveProperty("storage_path");
  });

  it("fails closed for incomplete or unsafe ready-document metadata", () => {
    const invalid = structuredClone(payload);
    invalid.tables.documents.rows[0]!.sha256 = "not-a-hash";
    expect(() => exportableAttachments(invalid)).toThrow();
  });
});
