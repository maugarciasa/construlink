"use client";

import dynamic from "next/dynamic";
import type { ChangeEvent, RefObject } from "react";
import { useStickyOpen } from "@/modules/shared/use-sticky-open";
import { Camera, Mic, Paperclip, ScanLine, X } from "lucide-react";
import { Button, FieldError } from "@/components/ui";
import type { VoiceExpenseData } from "@/modules/assistant/actions";
import { MAX_RECEIPT_FILES } from "@/modules/shared/receipt-limits";
import type { NfeKey } from "./nfe-key";
import { ReceiptList } from "./receipt-list";
import type { useReceiptPhotos } from "./use-receipt-photos";

const VoiceRecorder = dynamic(() => import("./voice-recorder").then((m) => m.VoiceRecorder), {
  ssr: false,
  loading: () => (
    <div aria-hidden="true" className="ui-button ui-button-secondary pointer-events-none w-full min-w-0">
      <span className="quick-pill">
        <Mic aria-hidden="true" size={16} />
        <span className="min-w-0 truncate">Gravar áudio</span>
      </span>
    </div>
  ),
});

const NfeKeyField = dynamic(() => import("./nfe-key-field").then((m) => m.NfeKeyField), {
  ssr: false,
  loading: () => <div className="min-h-11 rounded-xl border border-[var(--line)] bg-[var(--surface-soft)] opacity-50" />,
});

/** Atalhos de um toque no topo do formulário: foto e voz preenchem os campos de forma ágil no mobile. */
export function ReceiptQuickActions({
  workId,
  transcript,
  resetKey = 0,
  prepareVoiceResult,
  photos,
  fileRef,
  scanning,
  scanError,
  onPick,
  onRemoveAll,
  onRemoveAt,
}: {
  workId: string;
  transcript: string;
  resetKey?: number;
  prepareVoiceResult: () => (data: VoiceExpenseData) => void;
  photos: ReturnType<typeof useReceiptPhotos>;
  fileRef: RefObject<HTMLInputElement | null>;
  scanning: boolean;
  scanError?: string;
  onPick: (event: ChangeEvent<HTMLInputElement>) => void;
  onRemoveAll: () => void;
  onRemoveAt: (index: number) => void;
}) {
  const { fileNames, previews, preparingPhotos } = photos;
  const photoLabel = fileNames.length > 1 ? `${fileNames.length} fotos: ${fileNames.join(", ")}` : fileNames[0];
  const busy = preparingPhotos || scanning;
  const statusText = preparingPhotos
    ? "Preparando fotos…"
    : scanning
      ? "Lendo a nota…"
      : fileNames.length
        ? `${fileNames.length} de ${MAX_RECEIPT_FILES} ${fileNames.length === 1 ? "arquivo selecionado" : "arquivos selecionados"}.`
        : "";

  return (
    <div className="grid gap-2">
      <div className="receipt-quick grid grid-cols-2 gap-2">
        {/* plain <input>: .ui-input's width:100% beats sr-only and pushed the page sideways at 375px */}
        <input
          accept="image/jpeg,image/png,image/webp,application/pdf"
          aria-label="Foto da nota (opcional)"
          className="sr-only"
          id="receipt"
          multiple
          name="receipt"
          onChange={onPick}
          ref={fileRef}
          tabIndex={-1}
          type="file"
        />
        <button
          aria-busy={busy || undefined}
          className="ui-button ui-button-secondary w-full min-w-0"
          disabled={busy}
          onClick={() => fileRef.current?.click()}
          type="button"
        >
          <span className="quick-pill">
            <Camera aria-hidden="true" size={16} />
            {/* The button's accessible name stays "Foto da nota"; the reading/file-name state is visual only. */}
            <span className="sr-only">Foto da nota</span>
            <span aria-hidden="true" className="min-w-0 truncate">
              {preparingPhotos ? "Preparando foto…" : scanning ? "Lendo a nota…" : photoLabel || "Foto da nota"}
            </span>
          </span>
        </button>
        <VoiceRecorder key={resetKey} prepareResult={prepareVoiceResult} workId={workId} />
      </div>
      <span className="sr-only" role="status">{statusText}</span>
      {photos.photoError ? <FieldError id="photo-error">{photos.photoError}</FieldError> : null}
      {scanError ? <FieldError id="scan-error">{scanError}</FieldError> : null}
      {fileNames.length > 0 ? (
        <div className="grid gap-2 rounded-xl border border-[var(--input-border)] bg-[var(--surface-soft)] px-3 py-2 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 min-w-0 font-medium text-[var(--text)]">
              <Paperclip aria-hidden="true" size={13} className="shrink-0 text-[var(--muted)]" />
              <span className="truncate">{photoLabel}</span>
              <span className="shrink-0 text-[var(--muted)]">({fileNames.length}/{MAX_RECEIPT_FILES})</span>
            </span>
            <button
              aria-label="Remover fotos selecionadas"
              className="inline-flex min-h-11 items-center gap-1 font-semibold text-[var(--muted)] hover:text-[var(--danger-text)] transition-colors px-2 py-1 shrink-0"
              onClick={onRemoveAll}
              type="button"
            >
              <X aria-hidden="true" size={14} />
              <span>{fileNames.length > 1 ? "Remover todas" : "Remover"}</span>
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {fileNames.map((name, index) => (
              <div
                className="flex items-center gap-2 rounded-lg border border-[var(--input-border)] bg-[var(--surface)] pl-1.5 pr-1 py-1"
                key={`${name}-${index}`}
              >
                {previews[index] ? (
                  <>
                    {/* eslint-disable-next-line @next/next/no-img-element -- Pré-visualização local temporária (blob: URL) antes do upload */}
                    <img alt={name} className="h-9 w-9 shrink-0 rounded-md object-cover border border-[var(--line)]" src={previews[index]} />
                  </>
                ) : (
                  <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-[var(--surface-soft)] text-[var(--muted)]">
                    <Paperclip aria-hidden="true" size={14} />
                  </span>
                )}
                <span className="max-w-[7.5rem] truncate text-xs font-medium text-[var(--text)]">{name}</span>
                {fileNames.length > 1 ? (
                  <button
                    aria-label={`Remover ${name}`}
                    className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md text-[var(--muted)] hover:text-[var(--danger-text)] transition-colors"
                    onClick={() => onRemoveAt(index)}
                    type="button"
                  >
                    <X aria-hidden="true" size={14} />
                  </button>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      ) : null}
      {transcript ? <p className="text-xs text-[var(--muted)]">Entendi: “{transcript}”. Confira os campos antes de salvar.</p> : null}
    </div>
  );
}

/** Bloco "Chave e fotos da nota" do formulário de despesa; o estado fica no formulário. */
export function ReceiptOptions({
  open,
  resetKey = 0,
  workId,
  receipts,
  canDelete,
  nfe,
  photos,
  scanning,
  onRead,
  fileRef,
  onCameraCapture,
}: {
  open: boolean;
  resetKey?: number;
  workId: string;
  receipts: { id: string; url: string; mimeType: string }[];
  canDelete: boolean;
  nfe: { text: string; notice: string; onKey: (key: NfeKey) => void; onChange: (value: string) => void };
  photos: ReturnType<typeof useReceiptPhotos>;
  scanning: boolean;
  onRead: () => void;
  fileRef: RefObject<HTMLInputElement | null>;
  onCameraCapture: (files: File[]) => void;
}) {
  const details = useStickyOpen(open, resetKey);

  function handleCameraCapture(event: ChangeEvent<HTMLInputElement>) {
    const captured = Array.from(event.target.files ?? []);
    event.currentTarget.value = "";
    if (captured.length) onCameraCapture(captured);
  }

  const busy = photos.preparingPhotos || scanning;

  return (
    <details className="expense-options" onToggle={details.onToggle} open={details.open}>
      <summary><Camera aria-hidden="true" size={18} />Chave e fotos da nota</summary>
      <div className="grid gap-2.5 pt-2">
        <NfeKeyField key={resetKey} notice={nfe.notice} onKey={nfe.onKey} onValueChange={nfe.onChange} value={nfe.text} />

        <div className="grid gap-1.5">
          <p className="field-label mb-0">Fotos da nota (opcional)</p>
          <p className="text-xs text-[var(--muted)]">Até {MAX_RECEIPT_FILES} fotos. Use a câmera para acrescentar outra página ou selecione da galeria.</p>
          <div className="flex flex-wrap items-center gap-2">
            <input
              accept="image/jpeg,image/png,image/webp"
              capture="environment"
              className="peer sr-only"
              disabled={busy}
              id="receipt-camera"
              onChange={handleCameraCapture}
              type="file"
            />
            <label
              className={`ui-button ui-button-secondary inline-flex items-center gap-1.5 text-xs sm:text-sm peer-focus-visible:outline peer-focus-visible:outline-[3px] peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--focus)] ${busy ? "pointer-events-none opacity-50" : "cursor-pointer"}`}
              htmlFor="receipt-camera"
            >
              <Camera aria-hidden="true" size={16} />
              <span>Adicionar foto na obra</span>
            </label>
            <Button
              className="text-xs sm:text-sm"
              disabled={scanning || photos.preparingPhotos}
              onClick={() => fileRef.current?.click()}
              type="button"
              variant="secondary"
            >
              <Paperclip aria-hidden="true" size={16} />
              <span>Escolher arquivo ou PDF</span>
            </Button>
            {photos.fileNames.length ? (
              <Button disabled={scanning || photos.preparingPhotos || Boolean(photos.photoError)} onClick={onRead} type="button" variant="quiet">
                <ScanLine aria-hidden="true" size={16} />
                <span>{scanning ? "Lendo a nota…" : "Ler a nota de novo"}</span>
              </Button>
            ) : null}
          </div>
          <ReceiptList canRemove={canDelete} receipts={receipts} workId={workId} />
        </div>
      </div>
    </details>
  );
}
