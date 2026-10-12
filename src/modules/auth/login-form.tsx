"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { Button, FieldError, FieldLabel, Input } from "@/components/ui";
import { useHydrated } from "@/modules/shared/use-hydrated";
import { browserClient } from "./browser-client";

/** `next` já chega validado por safeNextPath (página de login). */
export function LoginForm({ onSwitchToSignUp, next = "/obras" }: { onSwitchToSignUp?: () => void; next?: string } = {}) {
  const hydrated = useHydrated();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const errorProps = error ? { "aria-describedby": "login-error", "aria-invalid": true } : {};

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setPending(true);
    const form = new FormData(event.currentTarget);
    const supabase = await browserClient();
    const { error: loginError } = await supabase.auth.signInWithPassword({
      email: String(form.get("email") ?? "").trim(),
      password: String(form.get("password") ?? ""),
    });
    setPending(false);
    if (loginError) {
      setError("E-mail ou senha inválidos. Verifique suas credenciais.");
      return;
    }
    // Full navigation clears cached private RSC data at an authentication boundary.
    window.location.assign(next);
  }

  return (
    <form className="grid gap-5" method="post" onSubmit={submit}>
      <div className="grid gap-1.5">
        <FieldLabel htmlFor="email">E-mail</FieldLabel>
        <Input
          autoComplete="username"
          id="email"
          name="email"
          {...errorProps}
          placeholder="seu@email.com"
          required
          type="email"
        />
      </div>

      <div className="grid gap-1.5">
        <div className="flex items-center justify-between">
          <FieldLabel htmlFor="password">Senha</FieldLabel>
          <Link
            className="inline-flex min-h-11 items-center text-xs font-semibold text-[var(--accent)] hover:underline"
            href="/recuperar-senha"
          >
            Esqueci minha senha
          </Link>
        </div>
        <Input
          autoComplete="current-password"
          id="password"
          name="password"
          {...errorProps}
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

      <div className="text-center text-xs text-[var(--muted)] pt-1">
        Não tem uma conta?{" "}
        {onSwitchToSignUp ? (
          <button
            type="button"
            onClick={onSwitchToSignUp}
            className="px-1.5 font-bold text-[var(--accent)] hover:underline"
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
