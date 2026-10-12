"use client";

import { Moon, Sun } from "lucide-react";
import { useEffect, useSyncExternalStore } from "react";

type Theme = "light" | "dark";
const themeEvent = "construlink:theme-change";

function getSavedTheme(): Theme {
  try {
    return window.localStorage.getItem("construlink-theme") === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

function subscribeTheme(callback: () => void) {
  window.addEventListener(themeEvent, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(themeEvent, callback);
    window.removeEventListener("storage", callback);
  };
}

function syncDocumentTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  const canvas = getComputedStyle(document.documentElement).getPropertyValue("--canvas").trim();
  if (canvas) {
    document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((meta) => {
      meta.content = canvas;
    });
  }
}

function applyTheme(theme: Theme) {
  syncDocumentTheme(theme);
  try {
    window.localStorage.setItem("construlink-theme", theme);
  } catch {
    // The selected theme still works for this page when storage is unavailable.
  }
  window.dispatchEvent(new Event(themeEvent));
}

export function ThemeSwitch() {
  const theme = useSyncExternalStore<Theme>(subscribeTheme, getSavedTheme, () => "light");

  useEffect(() => {
    syncDocumentTheme(theme);
  }, [theme]);

  const dark = theme === "dark";
  return (
    <button
      aria-checked={dark}
      aria-label="Tema escuro"
      className="theme-switch"
      onClick={() => {
        const next = dark ? "light" : "dark";
        applyTheme(next);
      }}
      role="switch"
      type="button"
    >
      {dark ? <Sun aria-hidden="true" size={17} /> : <Moon aria-hidden="true" size={17} />}
      <span className="theme-switch-label">Tema escuro</span>
    </button>
  );
}
