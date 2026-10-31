"use client";

import { FormEvent, useRef, useState } from "react";
import Link from "next/link";
import { Fingerprint, Mail } from "lucide-react";
import { Button, FieldError, FieldLabel, Input } from "@/components/ui";
import { useHydrated } from "@/modules/shared/use-hydrated";
import { browserClient } from "./browser-client";
import { loginErrorMessage } from "./login-error";
import { buildAuthCallbackUrl, isWebAuthnSupported, type SocialAuthProvider } from "./passwordless";

/** `next` já chega validado por safeNextPath (página de login). */
export function LoginForm({ onSwitchToSignUp, next = "/obras" }: { onSwitchToSignUp?: () => void; next?: string } = {}) {
  const hydrated = useHydrated();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [magicSent, setMagicSent] = useState(false);
  const [magicPending, setMagicPending] = useState(false);
  const [socialPending, setSocialPending] = useState<SocialAuthProvider | null>(null);
  const [biometricPending, setBiometricPending] = useState(false);
  const emailRef = useRef<HTMLInputElement>(null);

  const biometricSupported = hydrated && isWebAuthnSupported();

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

  async function handleMagicLink() {
    const email = emailRef.current?.value.trim();
    if (!email) {
      setError("Informe seu e-mail para receber o link de acesso.");
      emailRef.current?.focus();
      return;
    }
    setError("");
    setMagicPending(true);
    try {
      const supabase = await browserClient();
      const redirectTo = buildAuthCallbackUrl(window.location.origin, next);
      const { error: otpError } = await supabase.auth.signInWithOtp({
        email,
        options: {
          emailRedirectTo: redirectTo,
        },
      });
      if (otpError) {
        setError(loginErrorMessage(otpError));
        return;
      }
      setMagicSent(true);
    } catch {
      setError("Não foi possível enviar o link de acesso. Tente novamente.");
    } finally {
      setMagicPending(false);
    }
  }

  async function handleSocialLogin(provider: SocialAuthProvider) {
    setError("");
    setSocialPending(provider);
    try {
      const supabase = await browserClient();
      const redirectTo = buildAuthCallbackUrl(window.location.origin, next);
      const { error: oauthError } = await supabase.auth.signInWithOAuth({
        provider,
        options: {
          redirectTo,
        },
      });
      if (oauthError) {
        setError(loginErrorMessage(oauthError));
        setSocialPending(null);
      }
    } catch {
      setError("Não foi possível conectar com o provedor. Tente novamente.");
      setSocialPending(null);
    }
  }

  async function handleBiometricLogin() {
    setError("");
    setBiometricPending(true);
    try {
      if (!isWebAuthnSupported()) {
        setError("Seu navegador ou aparelho não suporta autenticação biométrica.");
        return;
      }
      const available = await window.PublicKeyCredential?.isUserVerifyingPlatformAuthenticatorAvailable?.();
      if (!available) {
        setError("Nenhum autenticador biométrico disponível neste aparelho.");
        return;
      }
      setError("Para acessar com biometria ou chave de acesso, cadastre sua chave nas configurações da conta após entrar.");
    } catch {
      setError("Não foi possível autenticar por biometria. Use seu e-mail e senha.");
    } finally {
      setBiometricPending(false);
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

      {magicSent ? (
        <div
          className="p-3 bg-[var(--surface-muted)] border border-[var(--border)] rounded-lg text-sm text-[var(--foreground)]"
          role="status"
        >
          <p className="font-semibold">Link enviado por e-mail!</p>
          <p className="text-xs text-[var(--muted-text)] mt-1">
            Verifique sua caixa de entrada para acessar diretamente sem senha.
          </p>
        </div>
      ) : null}

      <Button
        className="w-full mt-1"
        disabled={pending || magicPending || Boolean(socialPending) || !hydrated}
        size="lg"
        type="submit"
        variant="primary"
      >
        {pending ? "Acessando..." : "Entrar com senha"}
      </Button>

      <div className="relative my-2 text-center text-xs text-[var(--muted-text)] before:absolute before:inset-0 before:top-1/2 before:border-t before:border-[var(--border)]">
        <span className="relative bg-[var(--surface)] px-2">ou acesse sem senha</span>
      </div>

      <div className="grid gap-2">
        <Button
          type="button"
          variant="secondary"
          size="md"
          className="w-full flex items-center justify-center gap-2"
          disabled={pending || magicPending || Boolean(socialPending) || !hydrated}
          onClick={handleMagicLink}
        >
          <Mail size={16} />
          <span>{magicPending ? "Enviando link..." : "Receber link de acesso por e-mail"}</span>
        </Button>

        {biometricSupported ? (
          <Button
            type="button"
            variant="outline"
            size="md"
            className="w-full flex items-center justify-center gap-2"
            disabled={pending || biometricPending || !hydrated}
            onClick={handleBiometricLogin}
          >
            <Fingerprint size={16} />
            <span>{biometricPending ? "Verificando..." : "Entrar com biometria / Passkey"}</span>
          </Button>
        ) : null}

        <div className="grid grid-cols-2 gap-2 mt-1">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={pending || Boolean(socialPending) || !hydrated}
            onClick={() => handleSocialLogin("google")}
          >
            {socialPending === "google" ? "Conectando..." : "Google"}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={pending || Boolean(socialPending) || !hydrated}
            onClick={() => handleSocialLogin("apple")}
          >
            {socialPending === "apple" ? "Conectando..." : "Apple"}
          </Button>
        </div>
      </div>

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
