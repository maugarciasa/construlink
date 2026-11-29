"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { QrCode, X } from "lucide-react";
import { Button, FieldError, FieldLabel, Input } from "@/components/ui";
import { triggerHaptic } from "@/lib/haptics";
import { parseNfeKey, type NfeKey } from "./nfe-key";

// BarcodeDetector é experimental e não está nos tipos do TypeScript.
interface QrDetector {
  detect(source: HTMLVideoElement): Promise<{ rawValue: string }[]>;
}
type QrDetectorConstructor = new (options: { formats: string[] }) => QrDetector;

function detectorConstructor(): QrDetectorConstructor | null {
  if (typeof window === "undefined") return null;
  return (window as unknown as { BarcodeDetector?: QrDetectorConstructor }).BarcodeDetector ?? null;
}

const subscribeNever = () => () => undefined;
const cameraReaderSupported = () => detectorConstructor() !== null && Boolean(navigator.mediaDevices?.getUserMedia);

export const NFE_VALUE_NOTICE = "A chave não traz o valor; confira os campos.";
const INVALID_KEY = "Chave inválida. Confira os 44 números.";

/** Campo "Chave da nota": digite, cole ou leia o QR. Só valida a chave no aparelho; nunca consulta a SEFAZ. */
export function NfeKeyField({
  value,
  onValueChange,
  onKey,
  notice,
}: {
  value: string;
  onValueChange: (value: string) => void;
  onKey: (key: NfeKey) => void;
  notice: string;
}) {
  const supported = useSyncExternalStore(subscribeNever, cameraReaderSupported, () => false);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState("");
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const openingRef = useRef(false);
  const detectorRef = useRef<QrDetector | null>(null);
  const mountedRef = useRef(false);
  const onKeyRef = useRef(onKey);

  useEffect(() => {
    onKeyRef.current = onKey;
  });

  function stopCamera() {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setScanning(false);
  }
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stopCamera();
    };
  }, []);

  // Com a câmera aberta, tenta ler um QR a cada 300 ms até achar uma chave válida.
  useEffect(() => {
    if (!scanning) return;
    const detector = detectorRef.current;
    const video = videoRef.current;
    const stream = streamRef.current;
    if (!detector || !video || !stream) return;
    video.srcObject = stream;
    void video.play().catch(() => undefined);
    let cancelled = false;
    let busy = false;
    const timer = setInterval(async () => {
      if (cancelled || streamRef.current !== stream || busy || video.readyState < 2) return;
      busy = true;
      try {
        const codes = await detector.detect(video);
        if (cancelled || !mountedRef.current || streamRef.current !== stream) return;
        for (const code of codes) {
          const parsed = parseNfeKey(code.rawValue);
          if (parsed.ok) {
            stopCamera();
            setError("");
            onKeyRef.current(parsed.data);
            return;
          }
        }
        if (codes.length) setError("Esse QR não é de uma nota fiscal. Aponte para o QR da nota.");
      } catch {
        // frame ilegível: tenta de novo no próximo ciclo
      } finally {
        busy = false;
      }
    }, 300);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [scanning]);

  async function openCamera() {
    // Double tap or leaving the page while the permission prompt is open must not leave the camera on.
    if (openingRef.current) return;
    openingRef.current = true;
    setError("");
    // Built here, not in the effect: a throwing constructor must not take the form down.
    try {
      const Detector = detectorConstructor();
      if (!Detector) throw new Error("BarcodeDetector indisponível");
      detectorRef.current = new Detector({ formats: ["qr_code"] });
    } catch {
      openingRef.current = false;
      stopCamera();
      setError("Não deu para ler QR neste aparelho. Digite a chave.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
      if (!mountedRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = stream;
      setScanning(true);
    } catch {
      if (mountedRef.current) setError("Sem acesso à câmera. Libere a permissão ou digite a chave.");
    } finally {
      openingRef.current = false;
    }
  }

  function change(next: string) {
    onValueChange(next);
    const parsed = parseNfeKey(next);
    setError("");
    if (parsed.ok) {
      triggerHaptic("success");
      onKey(parsed.data);
    }
  }

  function check() {
    if (value.trim() && !parseNfeKey(value).ok) setError(INVALID_KEY);
  }

  // Only the typed-key error marks the input invalid; camera errors are not about its value.
  const invalid = error === INVALID_KEY;

  return (
    <div className="grid gap-2">
      <FieldLabel htmlFor="nfe-key">Chave da nota (opcional)</FieldLabel>
      <Input
        aria-describedby={invalid ? "nfe-key-error" : undefined}
        aria-invalid={invalid || undefined}
        autoComplete="off"
        id="nfe-key"
        inputMode="numeric"
        onBlur={check}
        onChange={(event) => change(event.target.value)}
        placeholder="44 números ou link do QR"
        value={value}
      />
      {supported ? (
        <Button onClick={scanning ? stopCamera : openCamera} type="button" variant="secondary">
          {scanning ? <X aria-hidden="true" size={18} /> : <QrCode aria-hidden="true" size={18} />}
          <span>{scanning ? "Fechar câmera" : "Ler QR"}</span>
        </Button>
      ) : (
        <p className="text-xs text-[var(--muted)]">Leitor de QR indisponível neste navegador; cole o link da nota ou digite os 44 números.</p>
      )}
      {scanning ? <video aria-label="Câmera para ler o QR da nota" className="aspect-square w-full rounded-lg bg-black object-cover" muted playsInline ref={videoRef} /> : null}
      {error ? <FieldError id="nfe-key-error">{error}</FieldError> : null}
      {/* Sempre montado (sr-only quando vazio) para anunciar atualizações da chave sem sair do fluxo. */}
      <p className="text-sm text-[var(--muted)] empty:sr-only" role="status">{notice}</p>
    </div>
  );
}
