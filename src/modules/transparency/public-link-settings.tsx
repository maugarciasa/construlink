"use client";

import { useActionState, useRef, useState } from "react";
import { Copy, Link2, X } from "lucide-react";
import { Button, ConfirmDialog, FieldError, FieldLabel, Input } from "@/components/ui";
import { formatTimestampBR } from "@/modules/sharing/invite";
import { keepFieldsOnSubmit } from "@/modules/shared/keep-fields";
import type { ActionState } from "@/modules/shared/result";
import { createPublicLinkAction, revokePublicLinkAction } from "./actions";
import { publicLinkPath } from "./paths";
import type { PublicLink } from "./service";

function shows(link: PublicLink) {
  return [link.showTotals && "totais", link.showCategories && "categorias", link.showBudget && "previsto", link.showProgress && "andamento"].filter(Boolean).join(", ");
}

function CopyLink({ token, id }: { token: string; id: string }) {
  const url = `${window.location.origin}${publicLinkPath(token)}`;
  const field = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState("");

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied("Link copiado");
    } catch {
      field.current?.select();
      setCopied("Não deu para copiar. Selecione o link e copie.");
    }
  }

  return (
    <div className="grid gap-2">
      <FieldLabel htmlFor={id}>Link para compartilhar</FieldLabel>
      <Input className="min-w-0" id={id} onFocus={(event) => event.currentTarget.select()} readOnly ref={field} value={url} />
      <Button className="w-full sm:w-auto sm:justify-self-start" onClick={copy} type="button" variant="secondary">
        <Copy aria-hidden="true" size={16} />
        <span>Copiar link</span>
      </Button>
      <p aria-live="polite" className="text-sm text-[var(--muted)]" role="status">{copied}</p>
    </div>
  );
}

function LinkRow({ workId, link }: { workId: string; link: PublicLink }) {
  const [state, revoke, pending] = useActionState<ActionState, FormData>(revokePublicLinkAction, {});
  const form = useRef<HTMLFormElement>(null);
  const [open, setOpen] = useState(false);
  const name = link.title ?? "Sem título";
  return (
    <li className="grid gap-2">
      <form action={revoke} className="flex flex-wrap items-center justify-between gap-2" ref={form}>
        <input name="workId" type="hidden" value={workId} />
        <input name="token" type="hidden" value={link.token} />
        <span className="text-sm">
          <strong>{name}</strong>
          <span className="text-[var(--muted)]">
            {" · "}mostra {shows(link)} · {link.expiresAt ? `vale até ${formatTimestampBR(link.expiresAt)}` : "sem validade"}
          </span>
        </span>
        <span className="flex flex-wrap gap-2">
          <Button aria-controls={`public-url-${link.token}`} aria-expanded={open} aria-label={`Mostrar link ${name}`} onClick={() => setOpen((v) => !v)} type="button" variant="quiet">
            <Link2 aria-hidden="true" size={16} />
            <span>Mostrar link</span>
          </Button>
          <ConfirmDialog
            confirmLabel="Desligar link"
            description="Quem tiver este link deixa de ver o resumo na hora. Para voltar, crie um link novo."
            onConfirm={() => form.current?.requestSubmit()}
            title={`Desligar o link ${name}?`}
            tone="danger"
            trigger={(openDialog) => (
              <Button aria-label={`Desligar link ${name}`} disabled={pending} onClick={openDialog} type="button" variant="quiet">
                <X aria-hidden="true" size={16} />
                <span>Desligar</span>
              </Button>
            )}
          />
        </span>
      </form>
      {open ? <CopyLink id={`public-url-${link.token}`} token={link.token} /> : null}
      {state.error ? <FieldError id={`public-link-error-${link.token}`}>{state.error}</FieldError> : null}
    </li>
  );
}

/** Seção "Link público" dos ajustes: só aparece para o dono. */
export function PublicLinkSettings({ workId, links, loadFailed = false }: { workId: string; links: PublicLink[]; loadFailed?: boolean }) {
  const [state, create, creating] = useActionState<ActionState, FormData>(createPublicLinkAction, {});

  return (
    <section aria-labelledby="public-link-title" className="grid gap-4 border-t border-[var(--line)] pt-4">
      <div className="grid gap-1">
        <h3 className="text-base font-bold" id="public-link-title">Link para a família ou sócios</h3>
        <p className="text-sm text-[var(--muted)]">
          Quem tiver o link vê o resumo sem entrar na conta. O nome da obra, o título e a previsão de término sempre aparecem. Descrições, fornecedores e notas fiscais nunca aparecem. Desligue o link quando não precisar mais.
        </p>
      </div>

      <form action={create} className="grid gap-3" key={`form-${state.id ?? "new"}`} onSubmit={keepFieldsOnSubmit(create)}>
        <input name="workId" type="hidden" value={workId} />
        <div className="grid gap-1.5">
          <FieldLabel htmlFor="public-link-title-input">Título do link</FieldLabel>
          <Input enterKeyHint="done" id="public-link-title-input" maxLength={80} name="title" placeholder="Ex.: Família" />
        </div>
        <fieldset className="grid gap-2">
          <legend className="text-sm font-semibold">O que mostrar</legend>
          <label className="flex items-center gap-2 text-sm"><input defaultChecked name="showTotals" type="checkbox" />Totais (gasto, pago e a pagar)</label>
          <label className="flex items-center gap-2 text-sm"><input defaultChecked name="showCategories" type="checkbox" />Gasto por categoria</label>
          <label className="flex items-center gap-2 text-sm"><input aria-describedby="public-link-budget-hint" name="showBudget" type="checkbox" />Valor previsto</label>
          <p className="text-sm text-[var(--muted)]" id="public-link-budget-hint">Mostra o valor previsto de cada categoria</p>
          <label className="flex items-center gap-2 text-sm"><input aria-describedby="public-link-progress-hint" defaultChecked name="showProgress" type="checkbox" />Andamento (do diário de obra)</label>
          <p className="text-sm text-[var(--muted)]" id="public-link-progress-hint">Mostra só o último percentual registrado no diário, nunca o texto</p>
        </fieldset>
        <div className="grid gap-1.5">
          <FieldLabel htmlFor="public-link-expires">Validade</FieldLabel>
          <select defaultValue="0" id="public-link-expires" name="expiresInDays">
            <option value="0">Sem validade</option>
            <option value="7">7 dias</option>
            <option value="30">30 dias</option>
            <option value="90">90 dias</option>
          </select>
        </div>
        <Button className="w-full sm:w-auto" disabled={creating} type="submit" variant="secondary">
          <Link2 aria-hidden="true" size={16} />
          <span>{creating ? "Criando…" : "Criar link público"}</span>
        </Button>
      </form>
      {state.error ? <FieldError id="public-link-create-error">{state.error}</FieldError> : null}
      {state.id ? <CopyLink id="public-url-new" key={state.id} token={state.id} /> : null}

      {loadFailed ? <p className="field-error" role="alert">Não foi possível carregar links públicos. Recarregue a página.</p> : links.length ? (
        <div className="grid gap-2">
          <h4 className="text-sm font-semibold">Links ativos</h4>
          <ul className="grid gap-2">
            {links.map((link) => <LinkRow key={link.token} link={link} workId={workId} />)}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
