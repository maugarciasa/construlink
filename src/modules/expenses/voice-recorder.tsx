"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Mic, Square, X } from "lucide-react";
import { Button, FieldError } from "@/components/ui";
import { transcribeExpenseAction, type VoiceExpenseData } from "@/modules/assistant/actions";
import { EDIT_OFFLINE_MESSAGE, offlineMessageOrThrow } from "./offline-draft";

const MAX_SECONDS = 90;

function pickMimeType() {
  for (const type of ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"]) {
    if (typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(type)) return type;
  }
  return "";
}

function formatDuration(totalSeconds: number) {
  const mins = String(Math.floor(totalSeconds / 60)).padStart(2, "0");
  const secs = String(totalSeconds % 60).padStart(2, "0");
  return `${mins}:${secs}`;
}

export function VoiceRecorder({
  workId,
  prepareResult,
}: {
  workId: string;
  prepareResult: () => (data: VoiceExpenseData) => void;
}) {
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [statusMessage, setStatusMessage] = useState("");
  const [processing, startProcessing] = useTransition();
  const [error, setError] = useState("");
  const recorderRef = useRef<MediaRecorder | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const mountedRef = useRef(true);
  const startingRef = useRef(false);
  const discardedRef = useRef(false);

  function clearTimers() {
    if (timerRef.current) clearTimeout(timerRef.current);
    if (tickRef.current) clearInterval(tickRef.current);
    timerRef.current = null;
    tickRef.current = null;
  }

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearTimers();
      const recorder = recorderRef.current;
      if (!recorder) return;
      // leaving the screen discards the recording: no paid transcription without an owner
      recorder.onstop = null;
      if (recorder.state !== "inactive") recorder.stop();
      recorder.stream.getTracks().forEach((track) => track.stop());
    };
  }, []);

  async function start() {
    if (startingRef.current) return;
    startingRef.current = true;
    try {
      await record();
    } finally {
      startingRef.current = false;
    }
  }

  async function record() {
    setError("");
    setStatusMessage("");
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setError(`${EDIT_OFFLINE_MESSAGE} Para lançar sem sinal, preencha os campos à mão.`);
      return;
    }
    const onResult = prepareResult();
    if (typeof MediaRecorder === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setError("Este navegador não grava áudio. Preencha à mão.");
      return;
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setError("Sem acesso ao microfone. Libere a permissão no navegador.");
      return;
    }
    if (!mountedRef.current) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }
    const mimeType = pickMimeType();
    const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    const chunks: Blob[] = [];
    discardedRef.current = false;
    recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
    recorder.onstop = () => {
      stream.getTracks().forEach((track) => track.stop());
      clearTimers();
      setRecording(false);
      setElapsed(0);
      if (discardedRef.current) {
        setStatusMessage("Gravação cancelada.");
        return;
      }
      const type = recorder.mimeType || mimeType || "audio/webm";
      const audio = new Blob(chunks, { type });
      if (audio.size < 1) {
        setError("Áudio muito curto. Fale antes de parar.");
        return;
      }
      setStatusMessage("Analisando áudio…");
      const body = new FormData();
      body.set("file", audio, "voz");
      body.set("workId", workId);
      startProcessing(async () => {
        const result = await transcribeExpenseAction(body).catch((err: unknown) => ({ ok: false as const, error: offlineMessageOrThrow(err) }));
        if (result.ok) {
          setStatusMessage("Áudio transcrito.");
          onResult(result.data);
        } else {
          setStatusMessage("");
          setError(result.error);
        }
      });
    };
    recorderRef.current = recorder;
    recorder.start();
    setElapsed(0);
    setRecording(true);
    setStatusMessage("Gravando áudio.");
    tickRef.current = setInterval(() => {
      setElapsed((seconds) => Math.min(seconds + 1, MAX_SECONDS));
    }, 1000);
    timerRef.current = setTimeout(() => recorder.state === "recording" && recorder.stop(), MAX_SECONDS * 1000);
  }

  function stop() {
    discardedRef.current = false;
    if (recorderRef.current?.state === "recording") recorderRef.current.stop();
  }

  function cancel() {
    discardedRef.current = true;
    if (recorderRef.current?.state === "recording") recorderRef.current.stop();
  }

  // Fragment: the caller lays the button out in its row; errors and cancel controls span cleanly.
  return (
    <>
      {recording ? (
        <div className="receipt-quick-full grid grid-cols-[1fr_auto] gap-2">
          <Button className="w-full min-w-0" onClick={stop} type="button" variant="danger">
            <Square aria-hidden="true" size={16} />
            <span className="min-w-0 truncate tabular-nums">
              Parar e enviar ({formatDuration(elapsed)} / {formatDuration(MAX_SECONDS)})
            </span>
          </Button>
          <Button aria-label="Cancelar gravação de áudio" onClick={cancel} type="button" variant="secondary">
            <X aria-hidden="true" size={16} />
            <span className="max-[359px]:sr-only">Cancelar</span>
          </Button>
        </div>
      ) : (
        <Button className="min-w-0" disabled={processing} onClick={start} type="button" variant="secondary">
          <span className="quick-pill">
            <Mic aria-hidden="true" size={16} />
            <span className="quick-label">{processing ? "Entendendo…" : "Gravar áudio"}</span>
          </span>
        </Button>
      )}
      <span className="sr-only" role="status">{statusMessage}</span>
      {error ? <div className="receipt-quick-full"><FieldError id="voice-error">{error}</FieldError></div> : null}
    </>
  );
}
