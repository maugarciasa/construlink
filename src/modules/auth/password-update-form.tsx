"use client";

import { FormEvent, useState } from "react";
import { clearPwaShellCache } from "@/modules/pwa/runtime";
import { Button, FieldLabel, PasswordInput } from "@/components/ui";
import { useHydrated } from "@/modules/shared/use-hydrated";
import { FieldMessages } from "@/modules/shared/field-messages";
import { fieldErrorProps } from "@/modules/shared/field-errors";
import { browserClient } from "./browser-client";
import { weakPasswordMessage } from "./login-error";
import { MIN_PASSWORD_LENGTH } from "./password-policy";

export function PasswordUpdateForm() {
  const hydrated = useHydrated();
  const [message, setMessage] = useState("");
  const [isError, setIsError] = useState(false);
  const [pending, setPending] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    setIsError(false);
    setFieldErrors({});
    let navigating = false;
    try {
      const form = new FormData(event.currentTarget);
      const password = String(form.get("password") ?? "");
      const confirmation = String(form.get("confirmation") ?? "");
      if (password.length < MIN_PASSWORD_LENGTH || password !== confirmation) {
        setMessage(`Use uma senha de pelo menos ${MIN_PASSWORD_LENGTH} caracteres e confirme-a exatamente igual.`);
        setIsError(true);
        setFieldErrors(password.length < MIN_PASSWORD_LENGTH ? { password: `Use uma senha de pelo menos ${MIN_PASSWORD_LENGTH} caracteres.` } : { confirmation: "Confirme a senha exatamente igual." });
        return;
      }
      setPending(true);
      const { error } = await (await browserClient()).auth.updateUser({ password });
      if (error) {
        const weak = weakPasswordMessage(error);
        setMessage(weak ?? "Não foi possível atualizar a senha. Solicite um novo link de recuperação.");
        setIsError(true);
        if (weak) setFieldErrors({ password: weak });
        return;
      }
      setMessage("Senha atualizada com sucesso! Redirecionando...");
      setIsError(false);
      await (await browserClient()).auth.signOut();
      await clearPwaShellCache();
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- navegação completa de propósito (router.push manteria o cache RSC privado); o destino é fixo
      window.location.assign("/entrar?senha=atualizada");
      navigating = true;
    } catch {
      setMessage("Não foi possível atualizar a senha. Tente novamente.");
      setIsError(true);
    } finally {
      if (!navigating) setPending(false);
    }
  }

  return (
    <form className="grid gap-5" method="post" onSubmit={submit}>
      <div className="grid gap-1.5">
        <FieldLabel htmlFor="new-password">{`Nova senha (mínimo ${MIN_PASSWORD_LENGTH} caracteres)`}</FieldLabel>
        <PasswordInput enterKeyHint="next"
          autoComplete="new-password"
          id="new-password"
          {...fieldErrorProps({ error: isError ? message : undefined, fieldErrors }, "password", "password-update-error")}
          minLength={MIN_PASSWORD_LENGTH}
          name="password"
          required
        />
      </div>

      <div className="grid gap-1.5">
        <FieldLabel htmlFor="confirm-password">Confirmar nova senha</FieldLabel>
        <PasswordInput enterKeyHint="go"
          autoComplete="new-password"
          id="confirm-password"
          {...fieldErrorProps({ error: isError ? message : undefined, fieldErrors }, "confirmation", "password-update-error")}
          minLength={MIN_PASSWORD_LENGTH}
          name="confirmation"
          required
        />
      </div>

      <FieldMessages state={{ error: isError ? message : undefined, fieldErrors }} id="password-update-error" />
      <div className="empty:absolute" role={isError ? "alert" : "status"} id="password-update-error">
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