"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button, ConfirmDialog } from "@/components/ui";
import { formatBRL } from "@/lib/format";
import { parseBRL } from "@/lib/money";
import { saveExpenseAction } from "./actions";
import { useDraftUser } from "./draft-user";
import {
  draftToFormData,
  failedDrafts,
  isBlockingError,
  isNetworkFailure,
  pendingLabel,
  syncableDrafts,
  type ExpenseDraft,
} from "./offline-draft";
import { DRAFTS_CHANGED, listDrafts, markDraftFailed, removeDraft, resetDraftAttempts } from "./offline-queue";

// Draft amounts are raw typed text: format when parseable, else show as typed.
function draftAmount(text: string) {
  try {
    return formatBRL(Number(parseBRL(text)));
  } catch {
    return `R$ ${text}`;
  }
}

/** Envia os rascunhos guardados sem sinal e mostra uma faixa discreta (no fluxo da página, sem cobrir a barra inferior). */
export function DraftSync() {
  const router = useRouter();
  const userId = useDraftUser();
  const [drafts, setDrafts] = useState<ExpenseDraft[]>([]);
  const [sent, setSent] = useState(false);
  const [problem, setProblem] = useState("");
  const syncing = useRef(false);

  const load = useCallback(async () => {
    if (!userId) return;
    try {
      setDrafts(await listDrafts(userId));
    } catch {
      setDrafts([]);
    }
  }, [userId]);

  const sync = useCallback(async () => {
    if (!userId || syncing.current || !navigator.onLine) return;
    syncing.current = true;
    try {
      // lock between tabs: otherwise two tabs would send the same draft twice
      const run = async () => {
        let delivered = 0;
        setProblem("");
        for (const draft of syncableDrafts(await listDrafts(userId))) {
          try {
            const result = await saveExpenseAction({}, draftToFormData(draft));
            if (result.error) {
              if (isBlockingError(result)) {
                setProblem(result.error);
                break;
              }
              // rejected by the server: park it so the rest of the queue keeps going
              await markDraftFailed(draft, result.error);
              continue;
            }
            await removeDraft(draft.id);
            delivered += 1;
          } catch (error) {
            if (isNetworkFailure(error, navigator.onLine)) break;
            // exceção do servidor: conta a tentativa neste rascunho e segue a fila (após MAX_AUTOMATIC_ATTEMPTS ele vira "não enviado")
            await markDraftFailed(draft, "Não foi possível enviar. Tente de novo.");
            continue;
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
      await load();
    }
  }, [load, router, userId]);

  useEffect(() => {
    void sync();
    const onVisible = () => {
      if (document.visibilityState === "visible") void sync();
    };
    const onOnline = () => void sync();
    const onChanged = () => void load();
    window.addEventListener("online", onOnline);
    window.addEventListener(DRAFTS_CHANGED, onChanged);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener(DRAFTS_CHANGED, onChanged);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [load, sync]);

  useEffect(() => {
    if (!sent) return;
    const timer = window.setTimeout(() => setSent(false), 4000);
    return () => window.clearTimeout(timer);
  }, [sent]);

  /** Reenvio manual de um rascunho que esgotou as tentativas automáticas. */
  async function retry(draft: ExpenseDraft) {
    await resetDraftAttempts(draft);
    void sync();
  }

  const pending = syncableDrafts(drafts).length;
  const failed = failedDrafts(drafts);
  const strip = "border-b border-[var(--line)] bg-[var(--surface)] px-4 py-2 text-sm break-words";
  return (
    <>
      <p className={`${strip} font-semibold empty:sr-only`} role="status">
        {pending ? `${pendingLabel(pending)}${problem ? `. ${problem}` : "."}` : sent ? "Enviadas." : ""}
      </p>
      {failed.length ? (
        <section aria-label="Despesas que não foram enviadas" className={`${strip} grid gap-2`}>
          <p className="font-semibold">Não foi possível enviar {failed.length === 1 ? "esta despesa" : "estas despesas"}:</p>
          <ul className="grid gap-2">
            {failed.map((draft) => (
              <li className="grid gap-2 sm:flex sm:items-center sm:justify-between" key={draft.id}>
                <span className="min-w-0">
                  {draft.description || "Sem descrição"} · {draftAmount(draft.amount)}
                  <span className="block text-[var(--muted)]">{draft.lastError}</span>
                </span>
                <div className="grid gap-2 sm:flex">
                  <Button className="w-full sm:w-auto" onClick={() => void retry(draft)} type="button" variant="secondary">
                    Tentar de novo
                  </Button>
                  <ConfirmDialog
                    confirmLabel="Descartar"
                    description="A despesa guardada neste aparelho será apagada e não será enviada."
                    onConfirm={() => void removeDraft(draft.id)}
                    title="Descartar esta despesa?"
                    tone="danger"
                    trigger={(open) => (
                      <Button className="w-full sm:w-auto" onClick={open} type="button" variant="secondary">
                        Descartar
                      </Button>
                    )}
                  />
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
