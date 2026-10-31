"use client";

import { FormEvent, useRef, useState } from "react";
import Link from "next/link";
import { Button, FieldError, FieldLabel, Input } from "@/components/ui";
import { useHydrated } from "@/modules/shared/use-hydrated";
import { browserClient } from "./browser-client";
import { loginErrorMessage } from "./login-error";

/** `next` já chega validado por safeNextPath (página de login). */
export function LoginForm({ onSwitchToSignUp, next = "/obras" }: { onSwitchToSignUp?: () => void; next?: string } = {}) {
  const hydrated = useHydrated();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const emailRef = useRef<HTMLInputElement>(null);


  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setPending(true);
    let navigating = false;
    try {
      const form = new FormData(event.currentTarget);
      const supabase = await browserClient();
      const { error: loginError } = await supabase.auth.signInWithPassword({
        email: String(form.get("email") ?? "").trim(),
        password: String(form.get("password") ?? ""),
      });
      if (loginError) {
        setError(loginErrorMessage(loginError));
        emailRef.current?.focus();
        return;
      }
      // Full navigation clears cached private RSC data at an authentication boundary.
      window.location.assign(next);
      navigating = true;
    } catch {
      setError("Não foi possível entrar. Tente novamente.");
      emailRef.current?.focus();
    } finally {
      if (!navigating) setPending(false);
    }
  }

  return (
    <form className="grid gap-5" method="post" onSubmit={submit}>
      <div className="grid gap-1.5">
        <FieldLabel htmlFor="email">E-mail</FieldLabel>
        <Input
          aria-describedby={error ? "login-error" : undefined}
          autoComplete="username"
          ref={emailRef}
          enterKeyHint="next"
          id="email"
          name="email"
          placeholder="seu@email.com"
          required
          type="email"
        />
      </div>

      <div className="grid gap-1.5">
        <div className="flex items-center justify-between">
          <FieldLabel htmlFor="password">Senha</FieldLabel>
          <Link
            className="inline-flex min-h-11 items-center text-sm font-semibold text-[var(--accent)] hover:underline"
            href="/recuperar-senha"
          >
            Esqueci minha senha
          </Link>
        </div>
        <Input
          aria-describedby={error ? "login-error" : undefined}
          autoComplete="current-password"
          enterKeyHint="go"
          id="password"
          name="password"
          placeholder="Sua senha segura"
          required
          type="password"
        />
      </div>

      {error ? <FieldError id="login-error">{error}</FieldError> : null}

      <Button
        className="w-full mt-1"
        disabled={pending || !hydrated}
        size="lg"
        type="submit"
        variant="primary"
      >
        {pending ? "Acessando..." : "Entrar"}
      </Button>

      <div className="text-center text-sm text-[var(--muted)] pt-1">
        Não tem uma conta?{" "}
        {onSwitchToSignUp ? (
          <button
            type="button"
            onClick={onSwitchToSignUp}
            className="inline-flex min-h-11 items-center px-1.5 font-bold text-[var(--accent)] hover:underline"
          >
            Criar conta
          </button>
        ) : (
          <Link href="/cadastrar" className="font-bold text-[var(--accent)] hover:underline">
            Criar conta
          </Link>
        )}
      </div>
    </form>
  );
}