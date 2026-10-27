"use client";

import { useActionState, useRef, useState } from "react";
import { Copy, Link2, UserMinus, X } from "lucide-react";
import { Button, ConfirmDialog, FieldError, FieldLabel, Input } from "@/components/ui";
import { keepFieldsOnSubmit } from "@/modules/shared/keep-fields";
import type { ActionState } from "@/modules/shared/result";
import { createInviteAction, removeMemberAction, revokeInviteAction } from "./actions";
import { formatTimestampBR, type InviteRole, inviteUrl, memberLabel, ROLE_LABEL } from "./invite";
import type { PendingInvite, WorkMember } from "./service";

const INVITE_ROLES: InviteRole[] = ["viewer", "launcher"];

function NewInviteLink({ token }: { token: string }) {
  const url = inviteUrl(window.location.origin, token);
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
      <FieldLabel htmlFor="invite-url">Link do convite</FieldLabel>
      <Input className="min-w-0" id="invite-url" onFocus={(event) => event.currentTarget.select()} readOnly ref={field} value={url} />
      <Button className="w-full sm:w-auto sm:justify-self-start" onClick={copy} type="button" variant="primary">
        <Copy aria-hidden="true" size={16} />
        <span>Copiar link</span>
      </Button>
      <p aria-live="polite" className="text-sm text-[var(--muted)]" role="status">{copied}</p>
    </div>
  );
}

function MemberRow({ workId, member, index }: { workId: string; member: WorkMember; index: number }) {
  const [state, remove, pending] = useActionState<ActionState, FormData>(removeMemberAction, {});
  const form = useRef<HTMLFormElement>(null);
  const label = memberLabel(index);
  return (
    <li className="grid gap-1">
      <form action={remove} className="flex flex-wrap items-center justify-between gap-2" ref={form}>
        <input name="workId" type="hidden" value={workId} />
        <input name="userId" type="hidden" value={member.userId} />
        <span className="text-sm">
          <strong>{label}</strong>
          <span className="text-[var(--muted)]"> · {ROLE_LABEL[member.role]} · entrou em {formatTimestampBR(member.joinedAt)}{member.inviteeEmail ? ` · convite para ${member.inviteeEmail}` : ""}</span>
        </span>
        <ConfirmDialog
          confirmLabel="Remover acesso"
          description="A pessoa deixa de ver a obra na hora. Para voltar, envie um link novo."
          onConfirm={() => form.current?.requestSubmit()}
          title={`Remover o acesso de ${label}?`}
          tone="danger"
          trigger={(open) => (
            <Button aria-label={`Remover acesso de ${label}`} disabled={pending} onClick={open} type="button" variant="quiet">
              <UserMinus aria-hidden="true" size={16} />
              <span>Remover acesso</span>
            </Button>
          )}
        />
      </form>
      {state.error ? <FieldError id={`member-error-${member.userId}`}>{state.error}</FieldError> : null}
    </li>
  );
}

function InviteRow({ workId, invite }: { workId: string; invite: PendingInvite }) {
  const [state, revoke, pending] = useActionState<ActionState, FormData>(revokeInviteAction, {});
  const until = formatTimestampBR(invite.expiresAt);
  return (
    <li className="grid gap-1">
      <form action={revoke} className="flex flex-wrap items-center justify-between gap-2">
        <input name="workId" type="hidden" value={workId} />
        <input name="token" type="hidden" value={invite.token} />
        <span className="text-sm">
          {invite.inviteeEmail ? <>Link para <strong>{invite.inviteeEmail}</strong> não usado · vale até {until}</> : <>Link não usado · vale até {until}</>}
        </span>
        <Button aria-label={`Cancelar link que vale até ${until}`} disabled={pending} type="submit" variant="quiet">
          <X aria-hidden="true" size={16} />
          <span>Cancelar link</span>
        </Button>
      </form>
      {state.error ? <FieldError id={`invite-error-${invite.token}`}>{state.error}</FieldError> : null}
    </li>
  );
}

/** Seção "Compartilhar" dos ajustes: só aparece para o dono. */
export function ShareSettings({ workId, members, invites, membersLoadFailed = false, invitesLoadFailed = false }: { workId: string; members: WorkMember[]; invites: PendingInvite[]; membersLoadFailed?: boolean; invitesLoadFailed?: boolean }) {
  const [state, create, creating] = useActionState<ActionState, FormData>(createInviteAction, {});

  return (
    <section aria-labelledby="share-title" className="grid gap-4 border-t border-[var(--line)] pt-4">
      <div className="grid gap-1">
        <h3 className="text-base font-bold" id="share-title">Compartilhar</h3>
        <p className="text-sm text-[var(--muted)]">
          Escolha o que a pessoa pode fazer: acompanhar a obra sem editar, ou só lançar despesas (sem ver orçamento nem relatórios). O link funciona uma vez e vale 7 dias. A pessoa precisa entrar com uma conta do Construlink. Você pode amarrar o link ao e-mail da pessoa.
        </p>
      </div>

      <form action={create} className="grid gap-3" onSubmit={keepFieldsOnSubmit(create)}>
        <input name="workId" type="hidden" value={workId} />
        <div className="grid gap-1.5">
          <FieldLabel htmlFor="invite-role">Papel da pessoa</FieldLabel>
          <select defaultValue="viewer" id="invite-role" name="role">
            {INVITE_ROLES.map((role) => <option key={role} value={role}>{ROLE_LABEL[role]}</option>)}
          </select>
        </div>
        <div className="grid gap-1.5">
          <FieldLabel htmlFor="invite-email">E-mail da pessoa (opcional)</FieldLabel>
          <Input autoComplete="off" id="invite-email" inputMode="email" maxLength={254} name="inviteeEmail" placeholder="nome@exemplo.com" type="email" />
          <p className="text-xs text-[var(--muted)]">Se preencher, só quem entrar com esse e-mail consegue aceitar o convite.</p>
        </div>
        <Button className="w-full sm:w-auto" disabled={creating} type="submit" variant="secondary">
          <Link2 aria-hidden="true" size={16} />
          <span>{creating ? "Gerando…" : "Gerar link de convite"}</span>
        </Button>
      </form>
      {state.error ? <FieldError id="invite-create-error">{state.error}</FieldError> : null}
      {state.id ? <NewInviteLink key={state.id} token={state.id} /> : null}

      <div className="grid gap-2">
        <h4 className="text-sm font-semibold">Pessoas com acesso</h4>
        {membersLoadFailed ? <p className="field-error" role="alert">Não foi possível carregar pessoas com acesso. Recarregue a página.</p> : members.length ? (
          <ul className="grid gap-2">
            {members.map((member, index) => (
              <MemberRow index={index} key={member.userId} member={member} workId={workId} />
            ))}
          </ul>
        ) : (
          <p className="text-sm text-[var(--muted)]">Ninguém além de você.</p>
        )}
      </div>

      {invitesLoadFailed ? <p className="field-error" role="alert">Não foi possível carregar convites. Recarregue a página.</p> : invites.length ? (
        <div className="grid gap-2">
          <h4 className="text-sm font-semibold">Links ainda não usados</h4>
          <ul className="grid gap-2">
            {invites.map((invite) => (
              <InviteRow invite={invite} key={invite.token} workId={workId} />
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
