import type { Metadata } from "next";
import Link from "next/link";
import { z } from "zod";
import { Card } from "@/components/ui";
import { AcceptInviteForm } from "@/modules/sharing/accept-invite-form";

// O token está na URL: nada de Referer com ele.
export const metadata: Metadata = { title: "Convite", referrer: "no-referrer" };

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const valid = z.uuid().safeParse(token).success;

  return (
    <div className="grid max-w-xl gap-6">
      <div>
        <p className="ui-page-eyebrow">Convite</p>
        <h1 className="ui-page-title">Acompanhar uma obra</h1>
      </div>
      <Card className="grid gap-4">
        {valid ? (
          <>
            <p className="text-base">
              Alguém compartilhou uma obra com você. Ao aceitar, você passa a ver despesas, orçamento e notas dessa obra, sem poder editar.
            </p>
            <p className="text-sm text-[var(--muted)]">O link funciona uma vez e vale 7 dias.</p>
            <AcceptInviteForm token={token} />
          </>
        ) : (
          <p className="field-error" role="alert">Link de convite inválido. Confira se copiou o endereço inteiro ou peça um link novo.</p>
        )}
        <Link className="inline-flex min-h-[44px] items-center text-sm font-bold text-[var(--action)]" href="/obras">Ir para suas obras</Link>
      </Card>
    </div>
  );
}
