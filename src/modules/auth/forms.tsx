"use client";

import { FormEvent, useActionState, useState } from "react";
import Link from "next/link";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { clearPwaShellCache } from "@/modules/pwa/runtime";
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
      setError("E-mail ou senha inválidos.");
      return;
    }
    const { data: works } = await supabase.from("works").select("id").limit(1);
    // Full navigation clears cached private RSC data at an authentication boundary.
    window.location.assign(works?.[0] ? "/obras" : "/obras/nova");
  }

  return (
    <form className="grid gap-4" onSubmit={submit}>
      <label className="grid gap-1" htmlFor="email">
        <span>E-mail</span>
        <input className="rounded border px-3 py-2" id="email" name="email" type="email" autoComplete="username" required />
      </label>
      <label className="grid gap-1" htmlFor="password">
        <span>Senha</span>
        <input className="rounded border px-3 py-2" id="password" name="password" type="password" autoComplete="current-password" required />
      </label>
      {error ? <p role="alert">{error}</p> : null}
      <button className="rounded bg-slate-900 px-4 py-2 text-white disabled:opacity-60" type="submit" disabled={pending}>
        {pending ? "Entrando…" : "Entrar"}
      </button>
      <Link className="w-fit underline" href="/recuperar-senha">Esqueci minha senha</Link>
    </form>
  );
}

export function RecoveryForm() {
  const [state, formAction, pending] = useActionState(requestPasswordRecoveryAction, {});

  return (
    <form className="grid gap-4" action={formAction}>
      <label className="grid gap-1" htmlFor="recovery-email">
        <span>E-mail</span>
        <input className="rounded border px-3 py-2" id="recovery-email" name="email" type="email" autoComplete="email" required />
      </label>
      {state.sent ? <p role="status">Se o e-mail estiver cadastrado, enviaremos as instruções de recuperação.</p> : null}
      <button className="rounded bg-slate-900 px-4 py-2 text-white disabled:opacity-60" type="submit" disabled={pending}>
        {pending ? "Enviando…" : "Enviar instruções"}
      </button>
    </form>
  );
}

export function PasswordUpdateForm() {
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    const form = new FormData(event.currentTarget);
    const password = String(form.get("password") ?? "");
    const confirmation = String(form.get("confirmation") ?? "");
    if (password.length < 12 || password !== confirmation) {
      setMessage("Use uma senha de pelo menos 12 caracteres e confirme-a corretamente.");
      return;
    }
    setPending(true);
    const { error } = await createSupabaseBrowserClient().auth.updateUser({ password });
    setPending(false);
    if (error) {
      setMessage("Não foi possível atualizar a senha. Solicite um novo link de recuperação.");
      return;
    }
    setMessage("Senha atualizada. Entre novamente com a nova senha.");
    await createSupabaseBrowserClient().auth.signOut();
  }

  return (
    <form className="grid gap-4" onSubmit={submit}>
      <label className="grid gap-1" htmlFor="new-password">
        <span>Nova senha</span>
        <input className="rounded border px-3 py-2" id="new-password" name="password" type="password" autoComplete="new-password" minLength={12} required />
      </label>
      <label className="grid gap-1" htmlFor="confirm-password">
        <span>Confirmar nova senha</span>
        <input className="rounded border px-3 py-2" id="confirm-password" name="confirmation" type="password" autoComplete="new-password" minLength={12} required />
      </label>
      {message ? <p role="status">{message}</p> : null}
      <button className="rounded bg-slate-900 px-4 py-2 text-white disabled:opacity-60" type="submit" disabled={pending}>
        {pending ? "Salvando…" : "Atualizar senha"}
      </button>
    </form>
  );
}

export function LogoutButton() {
  const [error, setError] = useState("");
  async function logout() {
    const { error: logoutError } = await createSupabaseBrowserClient().auth.signOut();
    if (logoutError) {
      setError("Não foi possível encerrar a sessão. Tente novamente.");
      return;
    }
    await clearPwaShellCache();
    // Full navigation clears cached private RSC data at an authentication boundary.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign("/entrar");
  }
  return (
    <div className="flex items-center gap-3">
      {error ? <span role="alert">{error}</span> : null}
      <button className="rounded border px-3 py-2" onClick={logout} type="button">Sair</button>
    </div>
  );
}
