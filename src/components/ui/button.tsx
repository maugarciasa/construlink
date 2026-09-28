import { forwardRef, type ButtonHTMLAttributes } from "react";

type ButtonVariant = "primary" | "secondary" | "quiet" | "danger";

export const Button = forwardRef<
  HTMLButtonElement,
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant }
>(function Button({ className = "", variant = "secondary", ...props }, ref) {
  return <button className={`ui-button ui-button-${variant} ${className}`.trim()} ref={ref} {...props} />;
});
