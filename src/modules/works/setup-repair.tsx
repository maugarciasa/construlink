"use client";

import { useActionState } from "react";
import { ensureInitialSetupAction, type ActionState } from "./actions";

export function InitialSetupRepair({ workId }: { workId: string }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(ensureInitialSetupAction, {});
  return (
    <section className="grid gap-2 rounded border p-4">
      <h2 className="font-semibold">Configuração sugerida</h2>
      <p className="text-sm">Confere itens iniciais ausentes sem sobrescrever, duplicar ou reativar itens existentes.</p>
      <form action={action}>
        <input type="hidden" name="workId" value={workId} />
        <button className="rounded border px-3 py-2 disabled:opacity-60" type="submit" disabled={pending}>
          {pending ? "Conferindo…" : "Conferir itens sugeridos"}
        </button>
      </form>
      {state.error ? <p role="alert">{state.error}</p> : null}
      {state.success ? <p role="status">{state.success}</p> : null}
    </section>
  );
}
