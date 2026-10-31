"use client";

import { KeyboardEvent, useState } from "react";
import { LoginForm } from "./login-form";
import { SignUpForm } from "./signup-form";

export function AuthCard({ initialTab = "login", next }: { initialTab?: "login" | "signup"; next?: string }) {
  const [tab, setTab] = useState<"login" | "signup">(initialTab);
  const tabs = [
    { id: "login", label: "Entrar" },
    { id: "signup", label: "Criar conta" },
  ] as const;

  // ARIA tabs pattern: only the selected tab is in the tab order; arrows/Home/End move between tabs.
  function onTabKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    const keys: Record<string, "login" | "signup"> = { ArrowLeft: "login", ArrowRight: "signup", Home: "login", End: "signup" };
    const target = keys[event.key];
    if (!target) return;
    event.preventDefault();
    setTab(target);
    document.getElementById(`auth-tab-${target}`)?.focus();
  }

  return (
    <div>
      {/* Segmented Control no estilo Apple */}
      <div
        aria-label="Opções de autenticação"
        className="mb-6 flex rounded-xl bg-black/[0.05] dark:bg-white/[0.08] p-1 text-sm font-semibold"
        role="tablist"
      >
        {tabs.map(({ id, label }) => (
          <button
            aria-controls="auth-tabpanel"
            aria-selected={tab === id}
            className={`flex-1 min-h-11 inline-flex items-center justify-center rounded-lg py-2 px-3 text-center transition-[background-color,color,box-shadow,transform] duration-150 active:scale-[0.98] ${
              tab === id
                ? "bg-[var(--surface)] text-[var(--text)] shadow-sm font-bold"
                : "text-[var(--muted)] hover:text-[var(--text)]"
            }`}
            id={`auth-tab-${id}`}
            key={id}
            onClick={() => setTab(id)}
            onKeyDown={onTabKeyDown}
            role="tab"
            tabIndex={tab === id ? 0 : -1}
            type="button"
          >
            {label}
          </button>
        ))}
      </div>

      <div aria-labelledby={`auth-tab-${tab}`} id="auth-tabpanel" role="tabpanel">
        {tab === "login" ? (
          <LoginForm next={next} onSwitchToSignUp={() => setTab("signup")} />
        ) : (
          <SignUpForm next={next} onSwitchToLogin={() => setTab("login")} />
        )}
      </div>
    </div>
  );
}
