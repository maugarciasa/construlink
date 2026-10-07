"use client";

import { useActionState, useState } from "react";
import { Archive, RotateCcw, Trash2 } from "lucide-react";
import { Button, Card } from "@/components/ui";
import { deleteWorkAction, setWorkArchivedAction, type ActionState } from "./actions";

export function ReactivateWorkButton({ workId }: { workId: string }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(setWorkArchivedAction, {});
  return (
    <form action={action} className="grid gap-1">
      <input type="hidden" name="workId" value={workId} />
      <input type="hidden" name="archive" value="0" />
      <Button type="submit" variant="secondary" size="sm" disabled={pending}>
        <RotateCcw size={14} className="mr-1" />
        {pending ? "Reativando…" : "Reativar"}
      </Button>
      {state.error ? <p className="text-xs text-[var(--danger)]" role="alert">{state.error}</p> : null}
    </form>
  );
}

export function WorkLifecycle({ workId, workName }: { workId: string; workName: string }) {
  const [archiveState, archive, archiving] = useActionState<ActionState, FormData>(setWorkArchivedAction, {});
  const [deleteState, remove, deleting] = useActionState<ActionState, FormData>(deleteWorkAction, {});
  const [typedName, setTypedName] = useState("");
  const confirmed = typedName.trim().toLowerCase() === workName.trim().toLowerCase();

  return (
    <Card className="grid gap-5 border-[var(--line)]">
      <div>
        <h2 className="text-base font-bold tracking-tight text-[var(--text)]">Encerrar obra</h2>
        <p className="text-xs text-[var(--muted)]">Arquivar preserva todo o histórico. Excluir só é possível enquanto a obra não tem nenhum registro além da configuração inicial.</p>
      </div>

      <form action={archive} className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--line)] pt-4">
        <input type="hidden" name="workId" value={workId} />
        <input type="hidden" name="archive" value="1" />
        <div>
          <p className="text-sm font-semibold text-[var(--text)]">Arquivar obra</p>
          <p className="text-xs text-[var(--muted)]">Sai da lista e do menu. Dá para reativar a qualquer momento.</p>
        </div>
        <Button type="submit" variant="secondary" disabled={archiving}>
          <Archive size={15} className="mr-1.5" />
          {archiving ? "Arquivando…" : "Arquivar obra"}
        </Button>
        {archiveState.error ? <p className="w-full text-xs text-[var(--danger)]" role="alert">{archiveState.error}</p> : null}
      </form>

      <form action={remove} className="grid gap-3 border-t border-[var(--line)] pt-4">
        <input type="hidden" name="workId" value={workId} />
        <div>
          <p className="text-sm font-semibold text-[var(--danger)]">Excluir obra</p>
          <p className="text-xs text-[var(--muted)]">Definitivo. Recusado se a obra já tiver lançamentos, orçamento, compras, profissionais, documentos ou diário.</p>
        </div>
        <label className="grid gap-1.5 text-xs font-semibold text-[var(--muted)]" htmlFor="confirm-work-name">
          Para confirmar, digite “{workName}”
          <input
            autoComplete="off"
            className="h-10 w-full rounded-xl border border-[var(--line-strong)] bg-[var(--surface)] px-3 text-sm text-[var(--text)] focus:outline-hidden focus:ring-2 focus:ring-[var(--danger)]"
            disabled={deleting}
            id="confirm-work-name"
            onChange={(event) => setTypedName(event.target.value)}
            value={typedName}
          />
        </label>
        <div>
          <Button type="submit" variant="danger" disabled={!confirmed || deleting}>
            <Trash2 size={15} className="mr-1.5" />
            {deleting ? "Excluindo…" : "Excluir obra"}
          </Button>
        </div>
        {deleteState.error ? <p className="text-xs font-medium text-[var(--danger)]" role="alert">{deleteState.error}</p> : null}
      </form>
    </Card>
  );
}
