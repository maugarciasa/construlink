"use client";

import { FormEvent, useState } from "react";
import { clearPwaShellCache } from "@/modules/pwa/runtime";
import { Button, FieldLabel, Input } from "@/components/ui";
import { useHydrated } from "@/modules/shared/use-hydrated";
import { browserClient } from "./browser-client";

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
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- navegação completa de propósito (router.push manteria o cache RSC privado); o destino é fixo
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
