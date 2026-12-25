"use client";

import { useState, useTransition } from "react";
import { FieldError } from "@/components/ui";
import { documentUrlAction } from "./actions";

/**
 * Abre o arquivo pelo link assinado que veio com a página. Link vencido (página aberta há minutos, app que voltou do
 * segundo plano) ou ausente é trocado por outro no toque. O link novo abre na mesma aba: depois de esperar a rede,
 * o Safari bloqueia abrir outra.
 */
export function OpenDocument({ workId, id, title, url, expiresAt }: { workId: string; id: string; title: string; url?: string; expiresAt: number }) {
  const [opening, startOpening] = useTransition();
  const [error, setError] = useState("");
  return (
    <>
      <a
        aria-disabled={opening || undefined}
        aria-label={`Abrir ${title}`}
        className="ui-button ui-button-secondary"
        href={url ?? "#"}
        onClick={(event) => {
          if (url && Date.now() < expiresAt) return;
          event.preventDefault();
          if (opening) return;
          setError("");
          startOpening(async () => {
            const result = await documentUrlAction(workId, id);
            if (result.ok) window.location.assign(result.data.url);
            else setError(result.error);
          });
        }}
        rel="noreferrer"
        target="_blank"
      >
        {opening ? "Abrindo…" : "Abrir"}
      </a>
      {error ? <FieldError id={`document-open-error-${id}`}>{error}</FieldError> : null}
    </>
  );
}
