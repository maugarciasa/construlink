"use client";

import { useEffect, useState, useTransition } from "react";
import type { ActionState } from "./result";

const NOTICE_EVENT = "construlink:notice";
const NOTICE_MS = 4000;
/** Com "Desfazer" o aviso fica mais tempo: a pessoa precisa ler, decidir e alcançar o botão. */
const UNDO_MS = 8000;

export interface Notice {
  message: string;
  /** Mostra "Desfazer". O resultado vira o próximo aviso; com erro, o botão continua ali. */
  undo?: () => Promise<ActionState>;
}

export function showNotice(notice: Notice) {
  window.dispatchEvent(new CustomEvent<Notice>(NOTICE_EVENT, { detail: notice }));
}

/** Fica no layout privado: o aviso sobrevive à troca de página e à linha que some da lista. */
export function NoticeRegion() {
  const [notice, setNotice] = useState<Notice | null>(null);
  const [undoing, startUndo] = useTransition();

  useEffect(() => {
    const show = (event: Event) => setNotice((event as CustomEvent<Notice>).detail);
    window.addEventListener(NOTICE_EVENT, show);
    return () => window.removeEventListener(NOTICE_EVENT, show);
  }, []);

  useEffect(() => {
    if (!notice || undoing) return;
    const timer = setTimeout(() => setNotice(null), notice.undo ? UNDO_MS : NOTICE_MS);
    return () => clearTimeout(timer);
  }, [notice, undoing]);

  const undo = notice?.undo;
  return (
    <div className="app-notice" data-open={notice ? true : undefined}>
      <p role="status">{notice?.message}</p>
      {undo ? (
        <button
          disabled={undoing}
          onClick={() => startUndo(async () => {
            const result = await undo();
            setNotice(result.error ? { message: result.error, undo } : { message: result.success ?? "Desfeito." });
          })}
          type="button"
        >
          {undoing ? "Desfazendo…" : "Desfazer"}
        </button>
      ) : null}
    </div>
  );
}
