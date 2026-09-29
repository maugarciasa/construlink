"use client";

import { useState, type FormEvent } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { financialAccountSchema } from "../schemas";

const accountTypeLabels = {
  checking: "Conta corrente",
  savings: "Poupança",
  cash: "Dinheiro",
  other: "Outra",
} as const;

export function AccountForm({
  workId,
  onCreated,
}: {
  workId: string;
  onCreated?: (accountId: string) => void;
}) {
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    setError("");
    setSaved("");
    const form = new FormData(event.currentTarget);
    const parsed = financialAccountSchema.safeParse({
      name: String(form.get("name") ?? ""),
      accountType: String(form.get("accountType") ?? ""),
      institution: String(form.get("institution") ?? "").trim() || undefined,
      identifierSuffix: String(form.get("identifierSuffix") ?? "").trim() || undefined,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Revise os dados da conta.");
      return;
    }

    setPending(true);
    const { data, error: insertError } = await createSupabaseBrowserClient()
      .from("financial_accounts")
      .insert({
        work_id: workId,
        name: parsed.data.name,
        account_type: parsed.data.accountType,
        institution: parsed.data.institution ?? null,
        identifier_suffix: parsed.data.identifierSuffix ?? null,
      })
      .select("id")
      .single();
    setPending(false);
    if (insertError || !data) {
      setError("Não foi possível cadastrar a conta. Verifique os dados e tente novamente.");
      return;
    }

    formElement.reset();
    setSaved("Conta financeira cadastrada.");
    onCreated?.(data.id);
  }

  return (
    <form className="grid gap-4" onSubmit={submit}>
      <label className="grid gap-1" htmlFor="financial-account-name">
        <span>Nome da conta</span>
        <input className="ui-input" id="financial-account-name" name="name" maxLength={120} required />
      </label>
      <label className="grid gap-1" htmlFor="financial-account-type">
        <span>Tipo</span>
        <select className="ui-input" id="financial-account-type" name="accountType" defaultValue="checking" required>
          {Object.entries(accountTypeLabels).map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
      </label>
      <label className="grid gap-1" htmlFor="financial-account-institution">
        <span>Instituição <span className="text-muted-foreground">(opcional)</span></span>
        <input className="ui-input" id="financial-account-institution" name="institution" maxLength={120} />
      </label>
      <label className="grid gap-1" htmlFor="financial-account-suffix">
        <span>Final da conta ou cartão <span className="text-muted-foreground">(opcional)</span></span>
        <input className="ui-input" id="financial-account-suffix" name="identifierSuffix" inputMode="numeric" maxLength={8} />
      </label>
      {error ? <p role="alert">{error}</p> : null}
      {saved ? <p role="status">{saved}</p> : null}
      <button className="w-fit rounded bg-slate-900 px-4 py-2 text-white disabled:opacity-60" type="submit" disabled={pending}>
        {pending ? "Salvando…" : "Cadastrar conta"}
      </button>
    </form>
  );
}



