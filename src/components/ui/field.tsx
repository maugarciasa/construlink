import type { LabelHTMLAttributes, ReactNode } from "react";

export function FieldLabel({ className = "", ...props }: LabelHTMLAttributes<HTMLLabelElement>) {
  return <label className={`field-label ${className}`.trim()} {...props} />;
}

export function FieldHint({ children, id }: { children: ReactNode; id?: string }) {
  return <span className="field-hint" id={id}>{children}</span>;
}

export function FieldError({ children, id }: { children: ReactNode; id: string }) {
  return <p aria-live="polite" className="field-error" id={id} role="alert">{children}</p>;
}
