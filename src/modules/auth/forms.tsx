"use client";

import { FormEvent, useActionState, useState } from "react";
import Link from "next/link";
import { LogOut } from "lucide-react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { clearPwaShellCache } from "@/modules/pwa/runtime";
import { Button, FieldError, FieldLabel, Input } from "@/components/ui";
import { requestPasswordRecoveryAction } from "./actions";

export function LoginForm() {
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
    const { data: works } = await supabase.from("works").select("id").limit(1);
    // Full navigation clears cached private RSC data at an authentication boundary.
    window.location.assign(works?.[0] ? "/obras" : "/obras/nova");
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
        {pending ? "Acessando..." : "Entrar na plataforma"}
      </Button>
    </form>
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
    if (password.length < 12 || password !== confirmation) {
      setMessage("Use uma senha de pelo menos 12 caracteres e confirme-a exatamente igual.");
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
    setMessage("Senha atualizada com sucesso! Você pode acessar novamente com sua nova credencial.");
    setIsError(false);
    await createSupabaseBrowserClient().auth.signOut();
  }

  return (
    <form className="grid gap-5" onSubmit={submit}>
      <div className="grid gap-1.5">
        <FieldLabel htmlFor="new-password">Nova senha (mínimo 12 caracteres)</FieldLabel>
        <Input
          autoComplete="new-password"
          id="new-password"
          minLength={12}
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
          minLength={12}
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

  async function logout() {
    const { error: logoutError } = await createSupabaseBrowserClient().auth.signOut();
    if (logoutError) {
      setError("Não foi possível encerrar a sessão.");
      return;
    }
    await clearPwaShellCache();
    // Full navigation clears cached private RSC data at an authentication boundary.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign("/entrar");
  }

  return (
    <div className="flex items-center gap-2">
      {error ? <span className="text-xs text-[var(--danger)]" role="alert">{error}</span> : null}
      <button
        aria-label="Encerrar sessão"
        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 text-xs font-semibold text-[var(--muted)] transition hover:bg-[var(--surface-soft)] hover:text-[var(--danger)]"
        onClick={logout}
        type="button"
      >
        <LogOut size={14} />
        <span>Sair</span>
      </button>
    </div>
  );
}
