"use client";

import { FormEvent, useRef, useState } from "react";
import Link from "next/link";
import { Button, FieldError, FieldLabel, Input, PasswordInput } from "@/components/ui";
import { useHydrated } from "@/modules/shared/use-hydrated";
import { FieldMessages } from "@/modules/shared/field-messages";
import { fieldErrorProps, validationFailure } from "@/modules/shared/field-errors";
import { browserClient } from "./browser-client";
import { weakPasswordMessage } from "./login-error";
import { MIN_PASSWORD_LENGTH } from "./password-policy";

export function SignUpForm({ onSwitchToLogin, next }: { onSwitchToLogin?: () => void; next?: string } = {}) {
  const hydrated = useHydrated();
  const [error, setError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [pending, setPending] = useState(false);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const confirmationRef = useRef<HTMLInputElement>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setFieldErrors({});
    setSuccessMessage("");
    setPending(true);
    let navigating = false;
    try {
      const form = new FormData(event.currentTarget);
      const email = String(form.get("email") ?? "").trim();
      const password = String(form.get("password") ?? "");
      const confirmation = String(form.get("confirmation") ?? "");

      const { signUpSchema } = await import("./schemas");
      const parsed = signUpSchema.safeParse({ email, password, confirmation });
      if (!parsed.success) {
        const failure = validationFailure(parsed.error);
        setError(parsed.error.issues[0]?.message ?? "Dados de cadastro inválidos.");
        setFieldErrors(failure.fieldErrors);
        // foco no primeiro campo com erro (email, password ou confirmation)
        const firstInvalid = Object.keys(failure.fieldErrors)[0];
        (firstInvalid === "password" ? passwordRef : firstInvalid === "confirmation" ? confirmationRef : emailRef).current?.focus();
        return;
      }

      const supabase = await browserClient();
      const emailRedirectTo =
        typeof window !== "undefined"
          ? `${window.location.origin}/auth/callback?next=${encodeURIComponent(next ?? "/obras")}`
          : undefined;

      const { data, error: signUpError } = await supabase.auth.signUp({
        email,
        password,
        options: emailRedirectTo ? { emailRedirectTo } : undefined,
      });

      if (signUpError) {
        // error.code is the stable contract; the English message is only a fallback for older Auth servers
        const code = signUpError.code;
        const weak = weakPasswordMessage(signUpError);
        if (weak) {
          setError(weak);
          setFieldErrors({ password: weak });
          passwordRef.current?.focus();
          return;
        }
        const msg = signUpError.message.toLowerCase();
        if (code === "user_already_exists" || code === "email_exists" || msg.includes("already registered") || msg.includes("user already exists")) {
          setError("Este e-mail já está cadastrado. Tente entrar ou recupere sua senha.");
        } else if (code === "signup_disabled" || code === "email_provider_disabled" || msg.includes("signups not allowed")) {
          setError("Cadastro desativado. Peça acesso a quem administra o Construlink.");
        } else {
          setError("Não foi possível criar a conta. Tente novamente mais tarde.");
        }
        emailRef.current?.focus();
        return;
      }

      if (data.session) {
        // Full navigation clears cached private RSC data at an authentication boundary.
        window.location.assign(next ?? "/obras");
        navigating = true;
        return;
      }

      setSuccessMessage(
        "Conta criada com sucesso! Verifique sua caixa de entrada para confirmar o e-mail antes de acessar."
      );
    } catch {
      setError("Não foi possível criar a conta. Tente novamente.");
    } finally {
      if (!navigating) setPending(false);
    }
  }

  return (
    <form className="grid gap-5" method="post" onSubmit={submit}>
      <div className="grid gap-1.5">
        <FieldLabel htmlFor="signup-email">E-mail</FieldLabel>
        <Input
          autoComplete="username"
          enterKeyHint="next"
          id="signup-email"
          ref={emailRef}
          {...fieldErrorProps({ error, fieldErrors }, "email", "signup-error")}
          name="email"
          placeholder="seu@email.com"
          required
          type="email"
        />
      </div>

      <div className="grid gap-1.5">
        <FieldLabel htmlFor="signup-password">{`Senha (mínimo ${MIN_PASSWORD_LENGTH} caracteres)`}</FieldLabel>
        <PasswordInput
          autoComplete="new-password"
          enterKeyHint="next"
          id="signup-password"
          ref={passwordRef}
          {...fieldErrorProps({ error, fieldErrors }, "password", "signup-error")}
          minLength={MIN_PASSWORD_LENGTH}
          name="password"
          placeholder="Crie sua senha"
          required
        />
      </div>

      <div className="grid gap-1.5">
        <FieldLabel htmlFor="signup-confirmation">Confirmar senha</FieldLabel>
        <PasswordInput
          autoComplete="new-password"
          enterKeyHint="go"
          id="signup-confirmation"
          ref={confirmationRef}
          {...fieldErrorProps({ error, fieldErrors }, "confirmation", "signup-error")}
          minLength={MIN_PASSWORD_LENGTH}
          name="confirmation"
          placeholder="Repita sua senha"
          required
        />
      </div>

      <FieldMessages state={{ error, fieldErrors }} id="signup-error" />
      {error ? <FieldError id="signup-error">{error}</FieldError> : null}

      {/* Always-mounted live region: text inserted into it is announced; empty, it takes no grid gap. */}
      <div className="empty:absolute" role="status">
        {successMessage ? (
          <div
            className="rounded-xl border border-[color-mix(in_srgb,var(--success)_30%,transparent)] bg-[color-mix(in_srgb,var(--success)_10%,var(--surface))] p-4 text-sm font-medium text-[var(--success-text)] grid gap-3"
          >
            <span>{successMessage}</span>
            {onSwitchToLogin ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={onSwitchToLogin}
                className="w-full bg-[var(--surface)] text-[var(--text)] shadow-xs"
              >
                Ir para o Login →
              </Button>
            ) : (
              <Link
                href="/entrar"
                className="inline-flex h-9 items-center justify-center rounded-lg bg-[var(--surface)] text-sm font-bold text-[var(--text)] shadow-xs hover:bg-[var(--surface-soft)]"
              >
                Ir para o Login →
              </Link>
            )}
          </div>
        ) : null}
      </div>

      <Button
        className="w-full mt-1"
        disabled={pending || !hydrated}
        size="lg"
        type="submit"
        variant="primary"
      >
        {pending ? "Criando conta..." : "Criar minha conta"}
      </Button>

      <p className="text-center text-sm text-[var(--muted)] [text-wrap:pretty]">
        Ao criar a conta você concorda com a{" "}
        <Link className="font-bold text-[var(--accent)] hover:underline" href="/privacidade">
          política de privacidade
        </Link>
        .
      </p>

      <div className="text-center text-sm text-[var(--muted)] pt-1">
        Já possui uma conta?{" "}
        {onSwitchToLogin ? (
          <button
            type="button"
            onClick={onSwitchToLogin}
            className="inline-flex min-h-11 items-center px-1.5 font-bold text-[var(--accent)] hover:underline"
          >
            Entrar
          </button>
        ) : (
          <Link href="/entrar" className="font-bold text-[var(--accent)] hover:underline">
            Entrar
          </Link>
        )}
      </div>
    </form>
  );
}