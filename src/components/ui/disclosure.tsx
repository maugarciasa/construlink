"use client";

import type { ReactNode } from "react";
import { Plus } from "lucide-react";
import { useStickyOpen } from "@/modules/shared/use-sticky-open";
import styles from "./disclosure.module.css";

/**
 * Formulário secundário recolhido em `<details>`: o conteúdo segue montado, então o que a pessoa digitou não se perde.
 * `open` abre sozinho (ex.: lista vazia), mas nunca fecha: salvar o primeiro item não pode esconder a confirmação.
 */
export function Disclosure({ title, open = false, variant = "card", children }: {
  title: ReactNode;
  open?: boolean;
  /** "card" para o formulário da página; "inline" para ação dentro de um cartão. */
  variant?: "card" | "inline";
  children: ReactNode;
}) {
  const details = useStickyOpen(open);
  return (
    <details className={`${styles.root} ${variant === "card" ? `ui-card ${styles.card}` : styles.inline}`} onToggle={details.onToggle} open={details.open}>
      <summary>
        <Plus aria-hidden="true" size={18} />
        {variant === "card" ? <h2 className="ui-card-title">{title}</h2> : <span>{title}</span>}
      </summary>
      <div className={styles.body}>{children}</div>
    </details>
  );
}
