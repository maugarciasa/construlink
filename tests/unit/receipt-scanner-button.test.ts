import { beforeEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  ReceiptScannerButton,
  validateReceiptFile,
  handleReceiptScan,
  MAX_RECEIPT_FILE_BYTES,
  ALLOWED_RECEIPT_MIME_TYPES,
  type ReceiptScannerButtonProps,
} from "@/modules/finance/components/receipt-scanner-button";
import type { ReceiptExtractionOutput } from "@/modules/assistant/schemas";

// Mock server actions
const mockScanReceiptAction = vi.fn();
vi.mock("@/modules/finance/actions", () => ({
  scanReceiptAction: (formData: FormData) => mockScanReceiptAction(formData),
}));

describe("ReceiptScannerButton and scan handler", () => {
  const sampleWorkId = "10000000-0000-4000-8000-000000000001";

  const sampleExtraction: ReceiptExtractionOutput = {
    counterpartyName: "Depósito São José Ltda",
    counterpartyDocument: "12.345.678/0001-90",
    issueDate: "2026-09-29",
    totalCents: 15450,
    items: [
      {
        description: "Cimento CP-II 50kg",
        quantity: 5,
        unit: "sc",
        unitPriceCents: 3090,
        totalCents: 15450,
      },
    ],
    notes: "NFC-e 12345",
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("Constants and validation", () => {
    it("defines MAX_RECEIPT_FILE_BYTES as 15 MiB", () => {
      expect(MAX_RECEIPT_FILE_BYTES).toBe(15 * 1024 * 1024);
    });

    it("allows standard image and PDF mime types", () => {
      expect(ALLOWED_RECEIPT_MIME_TYPES).toContain("image/jpeg");
      expect(ALLOWED_RECEIPT_MIME_TYPES).toContain("image/png");
      expect(ALLOWED_RECEIPT_MIME_TYPES).toContain("image/webp");
      expect(ALLOWED_RECEIPT_MIME_TYPES).toContain("application/pdf");
    });

    it("accepts valid file <= 15 MiB", () => {
      const file = new File(["dummy content"], "receipt.jpg", { type: "image/jpeg" });
      const result = validateReceiptFile(file);
      expect(result.valid).toBe(true);
      expect(result.error).toBeUndefined();
    });

    it("rejects empty file (0 bytes)", () => {
      const emptyFile = new File([], "empty.png", { type: "image/png" });
      const result = validateReceiptFile(emptyFile);
      expect(result.valid).toBe(false);
      expect(result.error).toBe("O arquivo deve ter entre 1 byte e 15 MiB.");
    });

    it("rejects file larger than 15 MiB", () => {
      const fakeLargeFile = {
        size: 15 * 1024 * 1024 + 1,
        type: "image/png",
        name: "big.png",
      } as unknown as File;

      const result = validateReceiptFile(fakeLargeFile);
      expect(result.valid).toBe(false);
      expect(result.error).toBe("O arquivo deve ter entre 1 byte e 15 MiB.");
    });

    it("accepts image/jpg and normalizes to JPEG", () => {
      const jpgFile = new File(["dummy content"], "camera_photo.jpg", { type: "image/jpg" });
      const result = validateReceiptFile(jpgFile);
      expect(result.valid).toBe(true);
      expect(result.error).toBeUndefined();
    });

    it("accepts mobile photo with empty mime type if file extension is .jpg", () => {
      const mobilePhoto = new File(["dummy content"], "IMG_2026.JPG", { type: "" });
      const result = validateReceiptFile(mobilePhoto);
      expect(result.valid).toBe(true);
      expect(result.error).toBeUndefined();
    });

    it("rejects unsupported MIME type", () => {
      const invalidTypeFile = new File(["text"], "notes.txt", { type: "text/plain" });
      const result = validateReceiptFile(invalidTypeFile);
      expect(result.valid).toBe(false);
      expect(result.error).toBe("Formato de arquivo não suportado. Envie PDF, JPEG, PNG ou WebP.");
    });
  });

  describe("handleReceiptScan logic", () => {
    it("rejects oversized file without calling scanReceiptAction", async () => {
      const onScanned = vi.fn();
      const onError = vi.fn();
      const onStart = vi.fn();
      const onFinish = vi.fn();

      const fakeLargeFile = {
        size: 16 * 1024 * 1024,
        type: "image/jpeg",
        name: "large.jpg",
      } as unknown as File;

      const result = await handleReceiptScan({
        file: fakeLargeFile,
        workId: sampleWorkId,
        onScanned,
        onError,
        onStart,
        onFinish,
      });

      expect(result.ok).toBe(false);
      expect(result.error).toBe("O arquivo deve ter entre 1 byte e 15 MiB.");
      expect(onError).toHaveBeenCalledWith("O arquivo deve ter entre 1 byte e 15 MiB.");
      expect(onScanned).not.toHaveBeenCalled();
      expect(mockScanReceiptAction).not.toHaveBeenCalled();
      expect(onStart).not.toHaveBeenCalled();
    });

    it("calls scanReceiptAction with FormData and triggers onScanned on success", async () => {
      mockScanReceiptAction.mockResolvedValueOnce({
        ok: true,
        data: sampleExtraction,
      });

      const onScanned = vi.fn();
      const onError = vi.fn();
      const onStart = vi.fn();
      const onFinish = vi.fn();

      const file = new File(["receipt image data"], "comprovante.jpg", { type: "image/jpeg" });

      const result = await handleReceiptScan({
        file,
        workId: sampleWorkId,
        onScanned,
        onError,
        onStart,
        onFinish,
      });

      expect(result.ok).toBe(true);
      expect(onStart).toHaveBeenCalledTimes(1);
      expect(onFinish).toHaveBeenCalledTimes(1);
      expect(onError).not.toHaveBeenCalled();

      // Check FormData passed to action
      expect(mockScanReceiptAction).toHaveBeenCalledTimes(1);
      const passedFormData = mockScanReceiptAction.mock.calls[0][0] as FormData;
      expect(passedFormData.get("workId")).toBe(sampleWorkId);
      expect(passedFormData.get("receiptFile")).toBe(file);

      // Verify onScanned called with data and original file
      expect(onScanned).toHaveBeenCalledWith(sampleExtraction, file);
    });

    it("handles action failure and calls onError without onScanned", async () => {
      mockScanReceiptAction.mockResolvedValueOnce({
        ok: false,
        error: "Não foi possível identificar o comprovante fiscal.",
      });

      const onScanned = vi.fn();
      const onError = vi.fn();
      const onStart = vi.fn();
      const onFinish = vi.fn();

      const file = new File(["blurry data"], "blurry.jpg", { type: "image/jpeg" });

      const result = await handleReceiptScan({
        file,
        workId: sampleWorkId,
        onScanned,
        onError,
        onStart,
        onFinish,
      });

      expect(result.ok).toBe(false);
      expect(result.error).toBe("Não foi possível identificar o comprovante fiscal.");
      expect(onError).toHaveBeenCalledWith("Não foi possível identificar o comprovante fiscal.");
      expect(onScanned).not.toHaveBeenCalled();
      expect(onStart).toHaveBeenCalledTimes(1);
      expect(onFinish).toHaveBeenCalledTimes(1);
    });

    it("catches network or runtime exception and passes message to onError", async () => {
      mockScanReceiptAction.mockRejectedValueOnce(new Error("Conexão interrompida"));

      const onScanned = vi.fn();
      const onError = vi.fn();

      const file = new File(["data"], "test.png", { type: "image/png" });

      const result = await handleReceiptScan({
        file,
        workId: sampleWorkId,
        onScanned,
        onError,
      });

      expect(result.ok).toBe(false);
      expect(result.error).toBe("Conexão interrompida");
      expect(onError).toHaveBeenCalledWith("Conexão interrompida");
      expect(onScanned).not.toHaveBeenCalled();
    });
  });

  describe("ReceiptScannerButton component rendering", () => {
    it("renders button with accessible label and hidden file input with camera capture", () => {
      const props: ReceiptScannerButtonProps = {
        workId: sampleWorkId,
        onScanned: vi.fn(),
      };

      const html = renderToStaticMarkup(React.createElement(ReceiptScannerButton, props));

      // Should contain button with user-friendly text
      expect(html).toContain("Escanear comprovante com IA");
      expect(html).toContain("<button");

      // Should contain hidden file input with correct accept and capture
      expect(html).toContain('type="file"');
      expect(html).toContain('accept="image/jpeg,image/png,image/webp,application/pdf"');
      expect(html).toContain('capture="environment"');

      // Accessibility live region
      expect(html).toContain('aria-live="polite"');
    });

    it("supports disabled prop", () => {
      const props: ReceiptScannerButtonProps = {
        workId: sampleWorkId,
        onScanned: vi.fn(),
        disabled: true,
      };

      const html = renderToStaticMarkup(React.createElement(ReceiptScannerButton, props));
      expect(html).toContain("disabled");
    });

    it("supports custom className", () => {
      const props: ReceiptScannerButtonProps = {
        workId: sampleWorkId,
        onScanned: vi.fn(),
        className: "custom-scanner-class",
      };

      const html = renderToStaticMarkup(React.createElement(ReceiptScannerButton, props));
      expect(html).toContain("custom-scanner-class");
    });
  });
});
