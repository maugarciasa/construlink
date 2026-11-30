"use client";

import { useActionState } from "react";
import { Check } from "lucide-react";
import { Button, FieldError } from "@/components/ui";
import type { ActionState } from "@/modules/shared/result";
import { useHydrated } from "@/modules/shared/use-hydrated";
import { acceptInviteAction } from "./actions";

export function AcceptInviteForm({ token }: { token: string }) {
  const hydrated = useHydrated();
  const [state, accept, pending] = useActionState<ActionState, FormData>(acceptInviteAction, {});
  return (
    <form action={accept} className="grid gap-3">
      <input name="token" type="hidden" value={token} />
      <Button className="w-full sm:w-auto sm:justify-self-start" disabled={pending || !hydrated} size="lg" type="submit" variant="primary">
        <Check aria-hidden="true" size={18} />
        <span>{pending ? "Aceitando…" : "Aceitar convite"}</span>
      </Button>
      {state.error ? <FieldError id="accept-invite-error">{state.error}</FieldError> : null}
    </form>
  );
}
