"use client";

import { useActionState, useRef } from "react";
import { Archive, RotateCcw, Trash2 } from "lucide-react";
import { Button, Card, ConfirmDialog, FieldError, FieldLabel, Input } from "@/components/ui";
import { keepFieldsOnSubmit } from "@/modules/shared/keep-fields";
import type { ActionState } from "@/modules/shared/result";
import { ShareSettings } from "@/modules/sharing/share-settings";
import type { PendingInvite, WorkMember } from "@/modules/sharing/service";
import { PublicLinkSettings } from "@/modules/transparency/public-link-settings";
import type { PublicLink } from "@/modules/transparency/service";
import { archiveWorkAction, deleteWorkAction, unarchiveWorkAction, updateWorkAction, updateWorkExpectedEndAction } from "./actions";

export function WorkSettings({
  workId,
  name,
  archived,
  expectedEndOn,
  members,
  invites,
  publicLinks,
  membersLoadFailed = false, invitesLoadFailed = false, publicLinksLoadFailed = false,
}: {
  workId: string;
  name: string;
  archived: boolean;
  expectedEndOn: string | null;
  members: WorkMember[];
  invites: PendingInvite[];
  publicLinks: PublicLink[];
  membersLoadFailed?: boolean; invitesLoadFailed?: boolean; publicLinksLoadFailed?: boolean;
}) {
  const [renameState, rename, renaming] = useActionState<ActionState, FormData>(updateWorkAction, {});
  const [endState, saveEnd, savingEnd] = useActionState<ActionState, FormData>(updateWorkExpectedEndAction, {});
  const [statusState, setStatus, changing] = useActionState<ActionState, FormData>(
    archived ? unarchiveWorkAction : archiveWorkAction,
    {},
  );
  const [deleteState, remove, deleting] = useActionState<ActionState, FormData>(deleteWorkAction, {});
  const deleteForm = useRef<HTMLFormElement>(null);

  return (
    <Card className="work-settings-card grid gap-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-bold">Ajustes da obra</h2>
        <span className="text-sm text-[var(--muted)]">Administração e acessos</span>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 sm:items-start">
        <form action={rename} className="grid gap-1.5" onSubmit={keepFieldsOnSubmit(rename)}>
          <input name="workId" type="hidden" value={workId} />
          <FieldLabel htmlFor="work-name">Nome</FieldLabel>
          <div className="flex flex-wrap gap-2">
            <Input enterKeyHint="next" className="min-w-0 flex-[1_1_10rem]" defaultValue={name} id="work-name" maxLength={120} name="name" required />
            <Button className="shrink-0" disabled={renaming} type="submit" variant="secondary">Salvar</Button>
          </div>
          {renameState.error ? <FieldError id="rename-error">{renameState.error}</FieldError> : null}
          {/* Status regions stay mounted (absolute while empty, so no grid gap) so the text change is announced. */}
          <p className="text-sm text-[var(--muted)] empty:absolute" role="status">{renameState.success}</p>
        </form>

        <form action={saveEnd} className="grid gap-1.5 border-t border-[var(--line)] pt-3.5 sm:border-t-0 sm:pt-0" onSubmit={keepFieldsOnSubmit(saveEnd)}>
          <input name="workId" type="hidden" value={workId} />
          <FieldLabel htmlFor="work-expected-end">Previsão de término</FieldLabel>
          <div className="flex flex-wrap gap-2">
            <Input
              aria-describedby="work-expected-end-hint"
              className="min-w-0 flex-[1_1_10rem]"
              defaultValue={expectedEndOn ?? ""}
              id="work-expected-end"
              name="expectedEndOn"
              type="date"
            />
            <Button className="shrink-0" disabled={savingEnd} type="submit" variant="secondary">Salvar</Button>
          </div>
          <p className="text-sm text-[var(--muted)]" id="work-expected-end-hint">Usada para projetar o custo final. Deixe vazio para remover.</p>
          {endState.error ? <FieldError id="expected-end-error">{endState.error}</FieldError> : null}
          <p className="text-sm text-[var(--muted)] empty:absolute" role="status">{endState.success}</p>
        </form>
      </div>

      <ShareSettings membersLoadFailed={membersLoadFailed} invitesLoadFailed={invitesLoadFailed} invites={invites} members={members} workId={workId} />

      <PublicLinkSettings loadFailed={publicLinksLoadFailed} links={publicLinks} workId={workId} />

      <div className="grid gap-3 border-t border-[var(--line)] pt-3.5 sm:grid-cols-2">
        <form action={setStatus} className="flex flex-wrap items-center justify-between gap-2.5">
          <input name="workId" type="hidden" value={workId} />
          <p className="text-sm text-[var(--muted)] flex-1 min-w-[11rem]">
            {archived ? "Obra arquivada. Reative para lançar despesas de novo." : "Arquivar esconde a obra da lista ativa e preserva as despesas."}
          </p>
          <Button disabled={changing} type="submit" variant="secondary">
            {archived ? <RotateCcw aria-hidden="true" size={15} /> : <Archive aria-hidden="true" size={15} />}
            <span>{archived ? "Reativar" : "Arquivar"}</span>
          </Button>
          {statusState.error ? <FieldError id="status-error">{statusState.error}</FieldError> : null}
        </form>

        <form
          action={remove}
          className="flex flex-wrap items-center justify-between gap-2.5 border-t border-[var(--line)] pt-3 sm:border-t-0 sm:pt-0"
          ref={deleteForm}
        >
          <input name="workId" type="hidden" value={workId} />
          <p className="text-sm text-[var(--muted)] flex-1 min-w-[11rem]">Só é possível excluir obra sem despesas.</p>
          <ConfirmDialog
            confirmLabel="Excluir obra"
            description="Não dá para desfazer."
            onConfirm={() => deleteForm.current?.requestSubmit()}
            title="Excluir esta obra?"
            tone="danger"
            trigger={(open) => (
              <Button disabled={deleting} onClick={open} type="button" variant="danger-soft">
                <Trash2 aria-hidden="true" size={15} />
                <span>Excluir</span>
              </Button>
            )}
          />
          {deleteState.error ? <FieldError id="delete-error">{deleteState.error}</FieldError> : null}
        </form>
      </div>
    </Card>
  );
}
