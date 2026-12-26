"use client";

import type { ReactNode } from "react";
import { ChevronDown, Plus } from "lucide-react";
import { useStickyOpen } from "@/modules/shared/use-sticky-open";
import styles from "./disclosure.module.css";

/**
 * Formulário secundário recolhido em `<details>`: o conteúdo segue montado, então o que a pessoa digitou não se perde.
 * `open` abre sozinho (ex.: lista vazia), mas nunca fecha: salvar o primeiro item não pode esconder a confirmação.
 */
export function Disclosure({ title, open = false, variant = "card", reveal = false, children }: {
  title: ReactNode;
  open?: boolean;
  /** "card" para o formulário da página; "inline" para ação dentro de um cartão. */
  variant?: "card" | "inline";
  /** Só mostra conteúdo, não cria nada: seta no lugar do "+". */
  reveal?: boolean;
  children: ReactNode;
}) {
  const details = useStickyOpen(open);
  return (
    <details className={`${styles.root} ${variant === "card" ? `ui-card ${styles.card}` : styles.inline}`} onToggle={details.onToggle} open={details.open}>
      <summary>
        {reveal ? <ChevronDown aria-hidden="true" className={styles.chevron} size={18} /> : <Plus aria-hidden="true" size={18} />}
        {variant === "card" ? <h2 className="ui-card-title">{title}</h2> : <span>{title}</span>}
      </summary>
      <div className={styles.body}>{children}</div>
    </details>
  );
}
