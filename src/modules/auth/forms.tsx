"use client";

import { FormEvent, KeyboardEvent, useActionState, useState } from "react";
import Link from "next/link";
import { clearPwaShellCache } from "@/modules/pwa/runtime";
import { Button, FieldError, FieldLabel, Input } from "@/components/ui";
import { requestPasswordRecoveryAction } from "./actions";
import { useHydrated } from "@/modules/shared/use-hydrated";

// O cliente Supabase e o zod só descem quando a pessoa envia o formulário; a abertura da página fica mais leve.
const browserClient = async () => (await import("@/lib/supabase/client")).createSupabaseBrowserClient();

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

export function SignUpForm({ onSwitchToLogin, next }: { onSwitchToLogin?: () => void; next?: string } = {}) {
  const hydrated = useHydrated();
  const [error, setError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [pending, setPending] = useState(false);
  const errorProps = error ? { "aria-describedby": "signup-error", "aria-invalid": true } : {};

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccessMessage("");
    setPending(true);
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim();
    const password = String(form.get("password") ?? "");
    const confirmation = String(form.get("confirmation") ?? "");

    const { signUpSchema } = await import("./schemas");
    const parsed = signUpSchema.safeParse({ email, password, confirmation });
    if (!parsed.success) {
      setPending(false);
      setError(parsed.error.issues[0]?.message ?? "Dados de cadastro inválidos.");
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
    setPending(false);

    if (signUpError) {
      // error.code is the stable contract; the English message is only a fallback for older Auth servers
      const code = signUpError.code;
      const msg = signUpError.message.toLowerCase();
      if (code === "user_already_exists" || code === "email_exists" || msg.includes("already registered") || msg.includes("user already exists")) {
        setError("Este e-mail já está cadastrado. Tente entrar ou recupere sua senha.");
      } else if (code === "signup_disabled" || code === "email_provider_disabled" || msg.includes("signups not allowed")) {
        setError("Cadastro desativado. Peça acesso a quem administra o Construlink.");
      } else {
        setError("Não foi possível criar a conta. Tente novamente mais tarde.");
      }
      return;
    }

    if (data.session) {
      // Full navigation clears cached private RSC data at an authentication boundary.
      window.location.assign(next ?? "/obras");
      return;
    }

    setSuccessMessage(
      "Conta criada com sucesso! Verifique sua caixa de entrada para confirmar o e-mail antes de acessar."
    );
  }

  return (
    <form className="grid gap-5" method="post" onSubmit={submit}>
      <div className="grid gap-1.5">
        <FieldLabel htmlFor="signup-email">E-mail</FieldLabel>
        <Input
          autoComplete="username"
          id="signup-email"
          {...errorProps}
          name="email"
          placeholder="seu@email.com"
          required
          type="email"
        />
      </div>

      <div className="grid gap-1.5">
        <FieldLabel htmlFor="signup-password">Senha (mínimo 6 caracteres)</FieldLabel>
        <Input
          autoComplete="new-password"
          id="signup-password"
          {...errorProps}
          minLength={6}
          name="password"
          placeholder="Crie sua senha"
          required
          type="password"
        />
      </div>

      <div className="grid gap-1.5">
        <FieldLabel htmlFor="signup-confirmation">Confirmar senha</FieldLabel>
        <Input
          autoComplete="new-password"
          id="signup-confirmation"
          {...errorProps}
          minLength={6}
          name="confirmation"
          placeholder="Repita sua senha"
          required
          type="password"
        />
      </div>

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
                className="inline-flex h-9 items-center justify-center rounded-lg bg-[var(--surface)] text-xs font-bold text-[var(--text)] shadow-xs hover:bg-[var(--surface-soft)]"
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

      <p className="text-center text-xs text-[var(--muted)]">
        Ao criar a conta você concorda com a{" "}
        <Link className="font-bold text-[var(--accent)] hover:underline" href="/privacidade">
          política de privacidade
        </Link>
        .
      </p>

      <div className="text-center text-xs text-[var(--muted)] pt-1">
        Já possui uma conta?{" "}
        {onSwitchToLogin ? (
          <button
            type="button"
            onClick={onSwitchToLogin}
            className="px-1.5 font-bold text-[var(--accent)] hover:underline"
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
            className={`flex-1 rounded-lg py-2 text-center transition-all duration-150 active:scale-[0.98] ${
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

export function RecoveryForm() {
  const [state, formAction, pending] = useActionState(requestPasswordRecoveryAction, {});

  return (
    <form action={formAction} className="grid gap-5">
      <div className="grid gap-1.5">
        <FieldLabel htmlFor="recovery-email">E-mail cadastrado</FieldLabel>
        <Input
          autoComplete="email"
          id="recovery-email"
          name="email"
          placeholder="seu@email.com"
          required
          type="email"
        />
      </div>

      <div className="empty:absolute" role="status">
        {state.sent ? (
          <div className="rounded-xl border border-[color-mix(in_srgb,var(--success)_30%,transparent)] bg-[color-mix(in_srgb,var(--success)_10%,var(--surface))] p-3.5 text-sm font-medium text-[var(--success-text)]">
            Se o e-mail estiver cadastrado, você receberá um link com as instruções para redefinir sua senha.
          </div>
        ) : null}
      </div>

      <Button
        className="w-full mt-1"
        disabled={pending}
        size="lg"
        type="submit"
        variant="primary"
      >
        {pending ? "Enviando instruções..." : "Enviar link de recuperação"}
      </Button>
    </form>
  );
}

export function PasswordUpdateForm() {
  const hydrated = useHydrated();
  const [message, setMessage] = useState("");
  const [isError, setIsError] = useState(false);
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    setIsError(false);
    const form = new FormData(event.currentTarget);
    const password = String(form.get("password") ?? "");
    const confirmation = String(form.get("confirmation") ?? "");
    if (password.length < 6 || password !== confirmation) {
      setMessage("Use uma senha de pelo menos 6 caracteres e confirme-a exatamente igual.");
      setIsError(true);
      return;
    }
    setPending(true);
    const { error } = await (await browserClient()).auth.updateUser({ password });
    setPending(false);
    if (error) {
      setMessage("Não foi possível atualizar a senha. Solicite um novo link de recuperação.");
      setIsError(true);
      return;
    }
    setMessage("Senha atualizada com sucesso! Redirecionando...");
    setIsError(false);
    await (await browserClient()).auth.signOut();
    await clearPwaShellCache();
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign("/entrar?senha=atualizada");
  }

  return (
    <form className="grid gap-5" method="post" onSubmit={submit}>
      <div className="grid gap-1.5">
        <FieldLabel htmlFor="new-password">Nova senha (mínimo 6 caracteres)</FieldLabel>
        <Input
          autoComplete="new-password"
          id="new-password"
          minLength={6}
          name="password"
          required
          type="password"
        />
      </div>

      <div className="grid gap-1.5">
        <FieldLabel htmlFor="confirm-password">Confirmar nova senha</FieldLabel>
        <Input
          autoComplete="new-password"
          id="confirm-password"
          minLength={6}
          name="confirmation"
          required
          type="password"
        />
      </div>

      <div className="empty:absolute" role="status">
        {message ? (
          <div
            className={`rounded-xl border p-3.5 text-sm font-medium ${
              isError
                ? "border-[color-mix(in_srgb,var(--danger)_30%,transparent)] bg-[color-mix(in_srgb,var(--danger)_10%,var(--surface))] text-[var(--danger-text)]"
                : "border-[color-mix(in_srgb,var(--success)_30%,transparent)] bg-[color-mix(in_srgb,var(--success)_10%,var(--surface))] text-[var(--success-text)]"
            }`}
          >
            {message}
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
        {pending ? "Salvando..." : "Salvar nova senha"}
      </Button>
    </form>
  );
}
