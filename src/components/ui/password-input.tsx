"use client";

import { forwardRef, useState, type InputHTMLAttributes } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Input } from "./input";

/** Campo de senha com o botão "Mostrar senha": no celular é fácil errar uma tecla sem perceber. */
export const PasswordInput = forwardRef<HTMLInputElement, Omit<InputHTMLAttributes<HTMLInputElement>, "type">>(
  function PasswordInput({ className = "", ...props }, ref) {
    const [visible, setVisible] = useState(false);
    const Icon = visible ? EyeOff : Eye;
    return (
      <div className="relative">
        <Input
          autoCapitalize="none"
          autoCorrect="off"
          className={`pr-12! ${className}`.trim()}
          ref={ref}
          spellCheck={false}
          type={visible ? "text" : "password"}
          {...props}
        />
        <button
          aria-controls={props.id}
          aria-label={visible ? "Ocultar senha" : "Mostrar senha"}
          className="absolute inset-y-0 right-0 inline-flex w-11 min-w-11! items-center justify-center rounded-r-xl text-[var(--muted)] hover:text-[var(--text)]"
          onClick={() => setVisible((shown) => !shown)}
          type="button"
        >
          <Icon aria-hidden="true" size={18} />
        </button>
      </div>
    );
  },
);
