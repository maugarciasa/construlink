import { forwardRef, type ButtonHTMLAttributes } from "react";

type ButtonVariant = "primary" | "secondary" | "quiet" | "danger" | "danger-soft" | "outline";
type ButtonSize = "sm" | "md" | "lg";

export const Button = forwardRef<
  HTMLButtonElement,
  ButtonHTMLAttributes<HTMLButtonElement> & {
    variant?: ButtonVariant;
    size?: ButtonSize;
  }
>(function Button(
  { className = "", variant = "secondary", size = "md", ...props },
  ref,
) {
  const sizeClass = size === "sm" ? "ui-button-sm" : size === "lg" ? "ui-button-lg" : "";
  return (
    <button
      className={`ui-button ui-button-${variant} ${sizeClass} ${className}`.trim()}
      ref={ref}
      {...props}
    />
  );
});
