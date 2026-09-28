import { useId, type ReactNode } from "react";

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  const titleId = useId();
  return (
    <section aria-labelledby={titleId} className="empty-state">
      <h2 className="empty-state-title" id={titleId}>{title}</h2>
      <p className="empty-state-description">{description}</p>
      {action}
    </section>
  );
}

export function Skeleton({
  className = "",
  label = "Carregando conteúdo",
}: {
  className?: string;
  label?: string;
}) {
  return <span aria-label={label} aria-busy="true" className={`skeleton ${className}`.trim()} role="status" />;
}
