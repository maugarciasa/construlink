import type { ReactNode } from "react";
import { Plus } from "lucide-react";
import styles from "./disclosure.module.css";

/**
 * Formulário secundário recolhido em `<details>`: o conteúdo segue montado, então o que a pessoa digitou não se perde.
 * `open` é o estado inicial e só volta a valer quando muda (ex.: a lista deixou de estar vazia).
 */
export function Disclosure({ title, open = false, variant = "card", children }: {
  title: ReactNode;
  open?: boolean;
  /** "card" para o formulário da página; "inline" para ação dentro de um cartão. */
  variant?: "card" | "inline";
  children: ReactNode;
}) {
  return (
    <details className={`${styles.root} ${variant === "card" ? `ui-card ${styles.card}` : styles.inline}`} open={open}>
      <summary>
        <Plus aria-hidden="true" size={18} />
        {variant === "card" ? <h2 className="ui-card-title">{title}</h2> : <span>{title}</span>}
      </summary>
      <div className={styles.body}>{children}</div>
    </details>
  );
}
