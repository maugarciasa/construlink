import type { LabelHTMLAttributes, ReactNode } from "react";

export function FieldLabel({ className = "", ...props }: LabelHTMLAttributes<HTMLLabelElement>) {
  return <label className={`field-label ${className}`.trim()} {...props} />;
}

export function FieldError({ children, id }: { children: ReactNode; id: string }) {
  return <p className="field-error" id={id} role="alert">{children}</p>;
}
