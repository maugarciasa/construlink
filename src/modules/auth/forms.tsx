"use client";

import { FormEvent, useActionState, useState } from "react";
import Link from "next/link";
import { LogOut } from "lucide-react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { clearPwaShellCache } from "@/modules/pwa/runtime";
import { clearDrafts, listDrafts } from "@/modules/expenses/offline-queue";
import { useDraftUser } from "@/modules/expenses/draft-user";
import { Button, ConfirmDialog, FieldError, FieldLabel, Input } from "@/components/ui";
import { requestPasswordRecoveryAction } from "./actions";
import { signUpSchema } from "./schemas";

/** `next` já chega validado por safeNextPath (página de login). */
export function LoginForm({ onSwitchToSignUp, next = "/obras" }: { onSwitchToSignUp?: () => void; next?: string } = {}) {
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setPending(true);
    const form = new FormData(event.currentTarget);
    const supabase = createSupabaseBrowserClient();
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
    <form className="grid gap-5" onSubmit={submit}>
      <div className="grid gap-1.5">
        <FieldLabel htmlFor="email">E-mail</FieldLabel>
        <Input
          autoComplete="username"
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
            className="text-xs font-semibold text-[var(--accent)] hover:underline"
            href="/recuperar-senha"
          >
            Esqueci minha senha
          </Link>
        </div>
        <Input
          autoComplete="current-password"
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
        disabled={pending}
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
            className="font-bold text-[var(--action)] hover:underline focus:outline-none"
          >
            Criar conta
          </button>
        ) : (
          <Link href="/cadastrar" className="font-bold text-[var(--action)] hover:underline">
            Criar conta
          </Link>
        )}
      </div>
    </form>
  );
}

export function SignUpForm({ onSwitchToLogin, next }: { onSwitchToLogin?: () => void; next?: string } = {}) {
  const [error, setError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccessMessage("");
    setPending(true);
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim();
    const password = String(form.get("password") ?? "");
    const confirmation = String(form.get("confirmation") ?? "");

    const parsed = signUpSchema.safeParse({ email, password, confirmation });
    if (!parsed.success) {
      setPending(false);
      setError(parsed.error.issues[0]?.message ?? "Dados de cadastro inválidos.");
      return;
    }

    const supabase = createSupabaseBrowserClient();
    const emailRedirectTo =
      typeof window !== "undefined"
        ? `${window.location.origin}/auth/callback?next=${encodeURIComponent(next ?? "/obras/nova")}`
        : undefined;

    const { data, error: signUpError } = await supabase.auth.signUp({
      email,
      password,
      options: emailRedirectTo ? { emailRedirectTo } : undefined,
    });
    setPending(false);

    if (signUpError) {
      const msg = signUpError.message.toLowerCase();
      if (msg.includes("already registered") || msg.includes("user already exists")) {
        setError("Este e-mail já está cadastrado. Tente entrar ou recupere sua senha.");
      } else if (msg.includes("signups not allowed")) {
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
    <form className="grid gap-5" onSubmit={submit}>
      <div className="grid gap-1.5">
        <FieldLabel htmlFor="signup-email">E-mail</FieldLabel>
        <Input
          autoComplete="username"
          id="signup-email"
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
          minLength={6}
          name="confirmation"
          placeholder="Repita sua senha"
          required
          type="password"
        />
      </div>

      {error ? <FieldError id="signup-error">{error}</FieldError> : null}

      {successMessage ? (
        <div
          className="rounded-xl border border-[color-mix(in_srgb,var(--success)_30%,transparent)] bg-[color-mix(in_srgb,var(--success)_10%,var(--surface))] p-4 text-sm font-medium text-[var(--success)] grid gap-3"
          role="status"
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

      <Button
        className="w-full mt-1"
        disabled={pending}
        size="lg"
        type="submit"
        variant="primary"
      >
        {pending ? "Criando conta..." : "Criar minha conta"}
      </Button>

      <div className="text-center text-xs text-[var(--muted)] pt-1">
        Já possui uma conta?{" "}
        {onSwitchToLogin ? (
          <button
            type="button"
            onClick={onSwitchToLogin}
            className="font-bold text-[var(--action)] hover:underline focus:outline-none"
          >
            Entrar
          </button>
        ) : (
          <Link href="/entrar" className="font-bold text-[var(--action)] hover:underline">
            Entrar
          </Link>
        )}
      </div>
    </form>
  );
}

export function AuthCard({ initialTab = "login", next }: { initialTab?: "login" | "signup"; next?: string }) {
  const [tab, setTab] = useState<"login" | "signup">(initialTab);

  return (
    <div>
      {/* Segmented Control no estilo Apple */}
      <div
        aria-label="Opções de autenticação"
        className="mb-6 flex rounded-xl bg-black/[0.05] dark:bg-white/[0.08] p-1 text-sm font-semibold"
        role="tablist"
      >
        <button
          aria-selected={tab === "login"}
          className={`flex-1 rounded-lg py-2 text-center transition-all duration-150 active:scale-[0.98] ${
            tab === "login"
              ? "bg-[var(--surface)] text-[var(--text)] shadow-sm font-bold"
              : "text-[var(--muted)] hover:text-[var(--text)]"
          }`}
          onClick={() => setTab("login")}
          role="tab"
          type="button"
        >
          Entrar
        </button>
        <button
          aria-selected={tab === "signup"}
          className={`flex-1 rounded-lg py-2 text-center transition-all duration-150 active:scale-[0.98] ${
            tab === "signup"
              ? "bg-[var(--surface)] text-[var(--text)] shadow-sm font-bold"
              : "text-[var(--muted)] hover:text-[var(--text)]"
          }`}
          onClick={() => setTab("signup")}
          role="tab"
          type="button"
        >
          Criar conta
        </button>
      </div>

      {tab === "login" ? (
        <LoginForm next={next} onSwitchToSignUp={() => setTab("signup")} />
      ) : (
        <SignUpForm next={next} onSwitchToLogin={() => setTab("login")} />
      )}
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

      {state.sent ? (
        <div
          className="rounded-xl border border-[color-mix(in_srgb,var(--success)_30%,transparent)] bg-[color-mix(in_srgb,var(--success)_10%,var(--surface))] p-3.5 text-sm font-medium text-[var(--success)]"
          role="status"
        >
          Se o e-mail estiver cadastrado, você receberá um link com as instruções para redefinir sua senha.
        </div>
      ) : null}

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
    const { error } = await createSupabaseBrowserClient().auth.updateUser({ password });
    setPending(false);
    if (error) {
      setMessage("Não foi possível atualizar a senha. Solicite um novo link de recuperação.");
      setIsError(true);
      return;
    }
    setMessage("Senha atualizada com sucesso! Redirecionando...");
    setIsError(false);
    await createSupabaseBrowserClient().auth.signOut();
    await clearPwaShellCache();
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign("/entrar?senha=atualizada");
  }

  return (
    <form className="grid gap-5" onSubmit={submit}>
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

      {message ? (
        <div
          className={`rounded-xl border p-3.5 text-sm font-medium ${
            isError
              ? "border-[color-mix(in_srgb,var(--danger)_30%,transparent)] bg-[color-mix(in_srgb,var(--danger)_10%,var(--surface))] text-[var(--danger)]"
              : "border-[color-mix(in_srgb,var(--success)_30%,transparent)] bg-[color-mix(in_srgb,var(--success)_10%,var(--surface))] text-[var(--success)]"
          }`}
          role="status"
        >
          {message}
        </div>
      ) : null}

      <Button
        className="w-full mt-1"
        disabled={pending}
        size="lg"
        type="submit"
        variant="primary"
      >
        {pending ? "Salvando..." : "Salvar nova senha"}
      </Button>
    </form>
  );
}

export function LogoutButton() {
  const [error, setError] = useState("");
  const userId = useDraftUser();

  async function logout() {
    // drafts belong to the user who wrote them: they do not outlive the session
    const { error: logoutError } = await createSupabaseBrowserClient().auth.signOut();
    if (logoutError) {
      setError("Não foi possível encerrar a sessão.");
      return;
    }
    // drafts belong to the user who wrote them: they do not outlive the session
    if (userId) await clearDrafts(userId).catch(() => undefined);
    await clearPwaShellCache();
    // Full navigation clears cached private RSC data at an authentication boundary.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign("/entrar");
  }

  return (
    <div className="flex items-center gap-2">
      {error ? <span className="text-xs text-[var(--danger)]" role="alert">{error}</span> : null}
      <ConfirmDialog
        confirmLabel="Sair e apagar"
        description="Há despesas guardadas neste aparelho que ainda não foram enviadas. Se sair agora, elas serão apagadas."
        onConfirm={() => void logout()}
        title="Sair com despesas sem enviar?"
        tone="danger"
        trigger={(open) => (
          <button
            aria-label="Sair"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 text-xs font-semibold text-[var(--muted)] transition hover:bg-[var(--surface-soft)] hover:text-[var(--danger)]"
            onClick={async () => {
              const pending = userId ? await listDrafts(userId).catch(() => []) : [];
              if (pending.length) open();
              else await logout();
            }}
            type="button"
          >
            <LogOut size={14} />
            <span>Sair</span>
          </button>
        )}
      />
    </div>
  );
}
