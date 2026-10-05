"use client";

import { useRef, useState, type ChangeEvent } from "react";
import { Camera, LoaderCircle } from "lucide-react";
import { scanReceiptAction } from "../actions";
import type { ReceiptExtractionOutput } from "../../assistant/schemas";

export const MAX_RECEIPT_FILE_BYTES = 15 * 1024 * 1024; // 15 MiB

export const ALLOWED_RECEIPT_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
] as const;

export interface ReceiptScannerButtonProps {
  workId: string;
  onScanned: (data: ReceiptExtractionOutput, file: File) => void;
  disabled?: boolean;
  className?: string;
}

export function validateReceiptFile(file: { size: number; type?: string; name?: string }): {
  valid: boolean;
  error?: string;
} {
  if (file.size < 1 || file.size > MAX_RECEIPT_FILE_BYTES) {
    return {
      valid: false,
      error: "O arquivo deve ter entre 1 byte e 15 MiB.",
    };
  }

  const rawType = (file.type || "").toLowerCase().trim();
  const normalizedType =
    rawType === "image/jpg" || rawType === "image/pjpeg"
      ? "image/jpeg"
      : rawType || (file.name?.match(/\.jpe?g$/i) ? "image/jpeg" : rawType);

  if (
    normalizedType &&
    !ALLOWED_RECEIPT_MIME_TYPES.includes(
      normalizedType as (typeof ALLOWED_RECEIPT_MIME_TYPES)[number]
    )
  ) {
    return {
      valid: false,
      error: "Formato de arquivo não suportado. Envie PDF, JPEG, PNG ou WebP.",
    };
  }

  return { valid: true };
}

export async function handleReceiptScan({
  file,
  workId,
  onScanned,
  scanAction = scanReceiptAction,
  onStart,
  onError,
  onFinish,
}: {
  file: File;
  workId: string;
  onScanned: (data: ReceiptExtractionOutput, file: File) => void;
  scanAction?: typeof scanReceiptAction;
  onStart?: () => void;
  onError?: (error: string) => void;
  onFinish?: () => void;
}): Promise<{ ok: boolean; error?: string }> {
  const validation = validateReceiptFile(file);
  if (!validation.valid) {
    const errorMsg = validation.error ?? "Arquivo inválido.";
    onError?.(errorMsg);
    return { ok: false, error: errorMsg };
  }

  onStart?.();

  try {
    const formData = new FormData();
    formData.set("workId", workId);
    formData.set("receiptFile", file);
    formData.set("file", file);

    const result = await scanAction(formData);

    if (result.ok) {
      onScanned(result.data, file);
      return { ok: true };
    } else {
      onError?.(result.error);
      return { ok: false, error: result.error };
    }
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Falha ao escanear comprovante.";
    onError?.(message);
    return { ok: false, error: message };
  } finally {
    onFinish?.();
  }
}

export function ReceiptScannerButton({
  workId,
  onScanned,
  disabled = false,
  className = "",
}: ReceiptScannerButtonProps): React.JSX.Element {
  const [isScanning, setIsScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleButtonClick = () => {
    if (disabled || isScanning) return;
    fileInputRef.current?.click();
  };

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    // Reset value so re-selecting the exact same file fires onChange again
    event.target.value = "";

    await handleReceiptScan({
      file,
      workId,
      onScanned,
      onStart: () => {
        setIsScanning(true);
        setError(null);
      },
      onError: (err) => {
        setError(err);
      },
      onFinish: () => {
        setIsScanning(false);
      },
    });
  };

  return (
    <div
      className={`receipt-scanner-container inline-flex flex-col items-start gap-1 ${className}`.trim()}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,application/pdf"
        capture="environment"
        className="hidden"
        tabIndex={-1}
        aria-hidden="true"
        onChange={handleFileChange}
      />
      <button
        type="button"
        onClick={handleButtonClick}
        disabled={disabled || isScanning}
        aria-busy={isScanning}
        className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-[var(--action)] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[var(--action-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)] disabled:cursor-wait disabled:opacity-65"
      >
        {isScanning ? (
          <>
            <LoaderCircle
              aria-hidden="true"
              className="animate-spin"
              size={18}
            />
            <span>Lendo comprovante com IA...</span>
          </>
        ) : (
          <>
            <Camera aria-hidden="true" size={18} />
            <span>Escanear comprovante com IA</span>
          </>
        )}
      </button>
      <div aria-live="polite" className="min-h-4">
        {error ? (
          <p className="finance-feedback finance-error text-xs" role="alert">
            {error}
          </p>
        ) : null}
      </div>
    </div>
  );
}
