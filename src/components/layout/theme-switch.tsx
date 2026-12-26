"use client";

import { Moon, Sun } from "lucide-react";
import { useEffect } from "react";
import { chooseTheme, syncDocumentTheme, useTheme } from "./theme";

/** Atalho do cabeçalho no computador. No celular ele some e a escolha fica em Minha conta, mas é este componente que aplica o tema nas telas logadas. */
export function ThemeSwitch() {
  const theme = useTheme();

  useEffect(() => {
    syncDocumentTheme(theme);
  }, [theme]);

  const dark = theme === "dark";
  return (
    <button
      aria-checked={dark}
      aria-label="Tema escuro"
      className="theme-switch"
      onClick={() => chooseTheme(dark ? "light" : "dark")}
      role="switch"
      type="button"
    >
      {dark ? <Sun aria-hidden="true" size={17} /> : <Moon aria-hidden="true" size={17} />}
      <span className="theme-switch-label">Tema escuro</span>
    </button>
  );
}
