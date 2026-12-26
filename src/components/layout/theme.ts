"use client";

import { useSyncExternalStore } from "react";

export type Theme = "light" | "dark";
/** "system" acompanha o aparelho e é o padrão de quem nunca escolheu. */
export type ThemeChoice = Theme | "system";

const STORAGE_KEY = "construlink-theme";
const CHANGE_EVENT = "construlink:theme-change";
const darkQuery = () => window.matchMedia("(prefers-color-scheme: dark)");

function savedChoice(): ThemeChoice {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    return saved === "dark" || saved === "light" ? saved : "system";
  } catch {
    return "system";
  }
}

function currentTheme(): Theme {
  const choice = savedChoice();
  return choice === "system" ? (darkQuery().matches ? "dark" : "light") : choice;
}

function subscribe(callback: () => void) {
  const media = darkQuery();
  window.addEventListener(CHANGE_EVENT, callback);
  window.addEventListener("storage", callback);
  media.addEventListener("change", callback);
  return () => {
    window.removeEventListener(CHANGE_EVENT, callback);
    window.removeEventListener("storage", callback);
    media.removeEventListener("change", callback);
  };
}

export const useTheme = () => useSyncExternalStore<Theme>(subscribe, currentTheme, () => "light");
export const useThemeChoice = () => useSyncExternalStore<ThemeChoice>(subscribe, savedChoice, () => "system");

export function syncDocumentTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  const canvas = getComputedStyle(document.documentElement).getPropertyValue("--canvas").trim();
  if (canvas) {
    document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((meta) => {
      meta.content = canvas;
    });
  }
}

export function chooseTheme(choice: ThemeChoice) {
  try {
    if (choice === "system") window.localStorage.removeItem(STORAGE_KEY);
    else window.localStorage.setItem(STORAGE_KEY, choice);
  } catch {
    // Sem armazenamento, a escolha vale só para esta página.
  }
  syncDocumentTheme(choice === "system" ? currentTheme() : choice);
  window.dispatchEvent(new Event(CHANGE_EVENT));
}
