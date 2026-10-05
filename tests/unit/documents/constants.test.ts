import { describe, expect, it } from "vitest";
import { normalizeDocumentMimeType } from "@/modules/documents/constants";

describe("normalizeDocumentMimeType", () => {
  it("preserves standard mime types", () => {
    expect(normalizeDocumentMimeType("document.pdf", "application/pdf")).toBe("application/pdf");
    expect(normalizeDocumentMimeType("photo.jpeg", "image/jpeg")).toBe("image/jpeg");
    expect(normalizeDocumentMimeType("graphic.png", "image/png")).toBe("image/png");
    expect(normalizeDocumentMimeType("banner.webp", "image/webp")).toBe("image/webp");
  });

  it("normalizes image/jpg and image/pjpeg to image/jpeg", () => {
    expect(normalizeDocumentMimeType("foto.jpg", "image/jpg")).toBe("image/jpeg");
    expect(normalizeDocumentMimeType("foto.jpeg", "image/pjpeg")).toBe("image/jpeg");
  });

  it("infers mime type from file extension when mime type is missing or generic", () => {
    expect(normalizeDocumentMimeType("foto.jpg", "")).toBe("image/jpeg");
    expect(normalizeDocumentMimeType("foto.jpeg", undefined)).toBe("image/jpeg");
    expect(normalizeDocumentMimeType("nota.pdf", "")).toBe("application/pdf");
    expect(normalizeDocumentMimeType("print.png", "")).toBe("image/png");
    expect(normalizeDocumentMimeType("imagem.webp", "")).toBe("image/webp");
  });

  it("returns unknown types unchanged for validation rejection", () => {
    expect(normalizeDocumentMimeType("planilha.xlsx", "application/vnd.openxmlformats")).toBe("application/vnd.openxmlformats");
    expect(normalizeDocumentMimeType("executavel.exe", "")).toBe("");
  });
});
