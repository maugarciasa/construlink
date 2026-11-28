"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Mic, Square } from "lucide-react";
import { Button, FieldError } from "@/components/ui";
import { transcribeExpenseAction, type VoiceExpenseData } from "@/modules/assistant/actions";
import { offlineMessageOrThrow } from "./offline-draft";

const MAX_SECONDS = 90;

function pickMimeType() {
  for (const type of ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"]) {
    if (typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(type)) return type;
  }
  return "";
}

export function VoiceRecorder({ workId, prepareResult }: { workId: string; prepareResult: () => (data: VoiceExpenseData) => void }) {
  const [recording, setRecording] = useState(false);
  const [processing, startProcessing] = useTransition();
  const [error, setError] = useState("");
  const recorderRef = useRef<MediaRecorder | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);
  const startingRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (timerRef.current) clearTimeout(timerRef.current);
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
    recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
    recorder.onstop = () => {
      stream.getTracks().forEach((track) => track.stop());
      if (timerRef.current) clearTimeout(timerRef.current);
      setRecording(false);
      const type = recorder.mimeType || mimeType || "audio/webm";
      const audio = new Blob(chunks, { type });
      if (audio.size < 1) {
        setError("Áudio muito curto. Fale antes de parar.");
        return;
      }
      const body = new FormData();
      body.set("file", audio, "voz");
      body.set("workId", workId);
      startProcessing(async () => {
        const result = await transcribeExpenseAction(body).catch((error: unknown) => ({ ok: false as const, error: offlineMessageOrThrow(error) }));
        if (result.ok) onResult(result.data);
        else setError(result.error);
      });
    };
    recorderRef.current = recorder;
    recorder.start();
    setRecording(true);
    timerRef.current = setTimeout(() => recorder.state === "recording" && recorder.stop(), MAX_SECONDS * 1000);
  }

  function stop() {
    if (recorderRef.current?.state === "recording") recorderRef.current.stop();
  }

  // Fragment: the caller lays the button out in its grid; the error spans the whole row.
  return (
    <>
      {recording ? (
        <Button className="w-full min-w-0" onClick={stop} type="button" variant="danger">
          <Square aria-hidden="true" size={16} />
          <span className="min-w-0 truncate">Parar e enviar</span>
        </Button>
      ) : (
        <Button className="w-full min-w-0" disabled={processing} onClick={start} type="button" variant="secondary">
          <span className="quick-pill">
            <Mic aria-hidden="true" size={16} />
            <span className="min-w-0 truncate">{processing ? "Entendendo…" : "Gravar áudio"}</span>
          </span>
        </Button>
      )}
      {error ? <div className="col-span-2"><FieldError id="voice-error">{error}</FieldError></div> : null}
    </>
  );
}
