import type { ReactNode } from "react";

/** Mensagem de página inteira (404, erro): um título, uma explicação e a saída. */
export function StatusPage({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <div className="empty-state">
      <h1 className="empty-state-title">{title}</h1>
      <p className="empty-state-description">{description}</p>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}
