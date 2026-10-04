"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { FileCheck2, FileUp, LoaderCircle, LockKeyhole } from "lucide-react";
import { getDocumentUrlAction, reserveDocumentAction, uploadDocumentAction } from "./actions";
import { MAX_DOCUMENT_BYTES, normalizeDocumentMimeType } from "./constants";

interface ReceiptItem {
  id: string;
  filename: string;
  createdAt: string;
}

export function ReceiptUploader({ workId, documents }: { workId: string; documents: ReceiptItem[] }) {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [reservation, setReservation] = useState<{ documentId: string } | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    setError("");
    if (!file) {
      setError("Escolha um comprovante para enviar.");
      return;
    }
    if (file.size < 1 || file.size > MAX_DOCUMENT_BYTES) {
      setError("O arquivo deve ter entre 1 byte e 15 MiB.");
      return;
    }

    setBusy(true);
    try {
      let activeReservation = reservation;
      if (!activeReservation) {
        const reserveData = new FormData();
        reserveData.set("workId", workId);
        reserveData.set("filename", file.name);
        reserveData.set("mimeType", normalizeDocumentMimeType(file.name, file.type));
        reserveData.set("sizeBytes", String(file.size));
        const reserved = await reserveDocumentAction(reserveData);
        if (!reserved.ok) throw new Error(reserved.error);
        activeReservation = { documentId: reserved.reservation.documentId };
        setReservation(activeReservation);
      }

      const uploadData = new FormData();
      uploadData.set("workId", workId);
      uploadData.set("documentId", activeReservation.documentId);
      uploadData.set("file", file);
      const uploaded = await uploadDocumentAction(uploadData);
      if (!uploaded.ok) throw new Error(uploaded.error);
      setMessage("Comprovante anexado.");
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Não foi possível enviar o comprovante.");
    } finally {
      setBusy(false);
    }
  }

  async function openDocument(documentId: string) {
    setError("");
    const popup = window.open("about:blank", "_blank");
    if (popup) popup.opener = null;
    const result = await getDocumentUrlAction(workId, documentId);
    if (!result.ok) {
      popup?.close();
      setError(result.error);
      return;
    }
    if (popup) popup.location.replace(result.url);
    else window.location.assign(result.url);
  }

  return (
    <div className="grid gap-6">
      <section aria-labelledby="receipt-upload-title" className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5 shadow-sm sm:p-7">
        <div className="mb-5 flex items-start gap-3">
          <span className="rounded-xl bg-[var(--accent-soft)] p-2.5 text-[var(--accent)]"><FileUp aria-hidden="true" size={20} /></span>
          <div>
            <h2 className="text-lg font-semibold" id="receipt-upload-title">Novo comprovante</h2>
            <p className="mt-1 max-w-2xl text-sm text-[var(--muted)]">PDF, JPEG, PNG ou WebP de até 15 MiB. O arquivo fica privado nesta obra.</p>
          </div>
        </div>
        <form className="grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end" onSubmit={submit}>
          <label className="grid gap-2 text-sm font-medium" htmlFor="receipt-file">
            Arquivo
            <input
              accept="application/pdf,image/jpeg,image/png,image/webp,.pdf,.jpg,.jpeg,.png,.webp"
              className="w-full rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-3 text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-[var(--accent-soft)] file:px-3 file:py-2 file:font-semibold file:text-[var(--accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)]"
              id="receipt-file"
              onChange={(event) => {
                setFile(event.currentTarget.files?.[0] ?? null);
                setReservation(null);
                setMessage("");
                setError("");
              }}
              type="file"
            />
          </label>
          <button
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[var(--action)] px-5 py-2.5 font-semibold text-white transition-colors hover:bg-[var(--action-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)] disabled:cursor-wait disabled:opacity-65"
            disabled={busy || !file}
            type="submit"
          >
            {busy ? <LoaderCircle aria-hidden="true" className="animate-spin" size={18} /> : <FileUp aria-hidden="true" size={18} />}
            {busy ? "Enviando…" : "Enviar comprovante"}
          </button>
        </form>
        <div aria-live="polite" className="mt-4 min-h-6 text-sm">
          {error ? <p className="text-[var(--danger)]" role="alert">{error}</p> : null}
          {message ? <p className="font-medium text-[var(--success)]" role="status">{message}</p> : null}
        </div>
        <p className="flex items-center gap-2 text-xs text-[var(--muted)]"><LockKeyhole aria-hidden="true" size={14} />A leitura é autorizada e usa um link temporário.</p>
      </section>

      <section aria-labelledby="receipt-list-title" className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5 shadow-sm sm:p-7">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold" id="receipt-list-title">Arquivos confirmados</h2>
            <p className="mt-1 text-sm text-[var(--muted)]">Os comprovantes ficam vinculados à obra nesta etapa.</p>
          </div>
          <span className="rounded-full bg-[var(--surface-soft)] px-3 py-1 text-sm tabular-nums">{documents.length}</span>
        </div>
        {documents.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--line)] px-4 py-8 text-center">
            <FileCheck2 aria-hidden="true" className="mx-auto text-[var(--muted)]" size={24} />
            <p className="mt-2 font-medium">Nenhum comprovante confirmado ainda.</p>
            <p className="mt-1 text-sm text-[var(--muted)]">Depois do envio, ele aparecerá aqui.</p>
          </div>
        ) : (
          <ul className="divide-y divide-[var(--line)]">
            {documents.map((document) => (
              <li className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-1 last:pb-1" key={document.id}>
                <div className="flex min-w-0 items-center gap-3">
                  <FileCheck2 aria-hidden="true" className="shrink-0 text-[var(--accent)]" size={19} />
                  <div className="min-w-0">
                    <p className="truncate font-medium">{document.filename}</p>
                    <p className="text-xs text-[var(--muted)]">{new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium" }).format(new Date(document.createdAt))}</p>
                  </div>
                </div>
                <button
                  className="rounded-lg border border-[var(--line)] px-3 py-2 text-sm font-semibold hover:bg-[var(--surface-soft)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)]"
                  onClick={() => void openDocument(document.id)}
                  type="button"
                >
                  Abrir comprovante
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

