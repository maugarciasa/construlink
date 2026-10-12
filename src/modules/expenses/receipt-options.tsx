"use client";

import type { ChangeEvent, RefObject } from "react";
import { Camera, ScanLine } from "lucide-react";
import { Button, FieldError, FieldLabel } from "@/components/ui";
import type { VoiceExpenseData } from "@/modules/assistant/actions";
import { MAX_RECEIPT_FILES } from "@/modules/shared/receipt-limits";
import type { NfeKey } from "./nfe-key";
import { NfeKeyField } from "./nfe-key-field";
import { ReceiptList } from "./receipt-list";
import type { useReceiptPhotos } from "./use-receipt-photos";
import { VoiceRecorder } from "./voice-recorder";

/** Bloco "Foto, voz ou chave da nota" do formulário de despesa; o estado fica no formulário. */
export function ReceiptOptions({
  open, workId, receipts, canDelete, transcript, prepareVoiceResult, nfe, photos, fileRef, scanError, scanning, onRead, onPick,
}: {
  open: boolean;
  workId: string;
  receipts: { id: string; url: string; mimeType: string }[];
  canDelete: boolean;
  transcript: string;
  prepareVoiceResult: () => (data: VoiceExpenseData) => void;
  nfe: { text: string; notice: string; onKey: (key: NfeKey) => void; onChange: (value: string) => void };
  photos: ReturnType<typeof useReceiptPhotos>;
  fileRef: RefObject<HTMLInputElement | null>;
  scanError: string;
  scanning: boolean;
  onRead: () => void;
  onPick: (event: ChangeEvent<HTMLInputElement>) => void;
}) {
  const { fileNames } = photos;
  const photoLabel = fileNames.length > 1 ? `${fileNames.length} fotos: ${fileNames.join(", ")}` : fileNames[0];
  return (
    <details className="expense-options" open={open ? true : undefined}>
      <summary>Foto, voz ou chave da nota</summary>
      <div className="grid gap-3 pt-3">
        <VoiceRecorder prepareResult={prepareVoiceResult} workId={workId} />
        {transcript ? <p className="text-sm text-[var(--muted)]">Entendi: “{transcript}”. Confira os campos antes de salvar.</p> : null}

        <NfeKeyField notice={nfe.notice} onKey={nfe.onKey} onValueChange={nfe.onChange} value={nfe.text} />

        <div className="grid gap-2">
          <FieldLabel htmlFor="receipt">Foto da nota (opcional)</FieldLabel>
          <p className="text-xs text-[var(--muted)]">Até {MAX_RECEIPT_FILES} fotos. A leitura da primeira começa assim que ela é escolhida.</p>
          {/* plain <input>: .ui-input's width:100% beats sr-only and pushed the page sideways at 375px */}
          <input
            accept="image/jpeg,image/png,image/webp,application/pdf"
            className="peer sr-only"
            id="receipt"
            multiple
            name="receipt"
            onChange={onPick}
            ref={fileRef}
            type="file"
          />
          <label className="ui-button ui-button-secondary w-full min-w-0 cursor-pointer peer-focus-visible:outline peer-focus-visible:outline-[3px] peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--focus)]" htmlFor="receipt">
            <Camera aria-hidden="true" size={18} />
            <span className="min-w-0 truncate">{photoLabel || "Fotografar ou escolher a nota"}</span>
          </label>
          {fileNames.length ? (
            <Button disabled={scanning || photos.preparingPhotos || Boolean(photos.photoError)} onClick={onRead} type="button" variant="quiet">
              <ScanLine aria-hidden="true" size={16} />
              <span>{scanning ? "Lendo a nota…" : "Ler a nota de novo"}</span>
            </Button>
          ) : null}
          {photos.photoError ? <FieldError id="photo-error">{photos.photoError}</FieldError> : null}
          {scanError ? <FieldError id="scan-error">{scanError}</FieldError> : null}
          <ReceiptList canRemove={canDelete} receipts={receipts} workId={workId} />
        </div>
      </div>
    </details>
  );
}
