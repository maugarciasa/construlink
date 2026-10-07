"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { saveExpenseAction } from "./actions";
import { draftToFormData, isNetworkFailure, pendingLabel } from "./offline-draft";
import { DRAFTS_CHANGED, listDrafts, removeDraft } from "./offline-queue";

/** Envia os rascunhos guardados sem sinal e mostra uma faixa discreta (no fluxo da página, sem cobrir a barra inferior). */
export function DraftSync() {
  const router = useRouter();
  const [pending, setPending] = useState(0);
  const [sent, setSent] = useState(false);
  const [problem, setProblem] = useState("");
  const syncing = useRef(false);

  const count = useCallback(async () => {
    try {
      setPending((await listDrafts()).length);
    } catch {
      setPending(0);
    }
  }, []);

  const sync = useCallback(async () => {
    if (syncing.current || !navigator.onLine) return;
    syncing.current = true;
    try {
      // lock between tabs: otherwise two tabs would send the same draft twice
      const run = async () => {
        let delivered = 0;
        setProblem("");
        for (const draft of await listDrafts()) {
          try {
            const result = await saveExpenseAction({}, draftToFormData(draft));
            if (result.error) {
              setProblem(result.error);
              break;
            }
            await removeDraft(draft.id);
            delivered += 1;
          } catch (error) {
            if (!isNetworkFailure(error, navigator.onLine)) setProblem("Não foi possível enviar. Tente de novo.");
            break;
          }
        }
        if (delivered) {
          setSent(true);
          router.refresh();
        }
      };
      if (navigator.locks) await navigator.locks.request("construlink-draft-sync", run);
      else await run();
    } catch {
      // IndexedDB unavailable: nothing to send
    } finally {
      syncing.current = false;
      await count();
    }
  }, [count, router]);

  useEffect(() => {
    void sync();
    const onVisible = () => {
      if (document.visibilityState === "visible") void sync();
    };
    const onOnline = () => void sync();
    const onChanged = () => void count();
    window.addEventListener("online", onOnline);
    window.addEventListener(DRAFTS_CHANGED, onChanged);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener(DRAFTS_CHANGED, onChanged);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [count, sync]);

  useEffect(() => {
    if (!sent) return;
    const timer = window.setTimeout(() => setSent(false), 4000);
    return () => window.clearTimeout(timer);
  }, [sent]);

  if (!pending && !sent) return null;
  return (
    <p className="border-b border-[var(--line)] bg-[var(--surface)] px-4 py-2 text-sm font-semibold break-words" role="status">
      {pending ? `${pendingLabel(pending)}${problem ? `. ${problem}` : "."}` : "Enviadas."}
    </p>
  );
}
