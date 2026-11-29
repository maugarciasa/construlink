"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button, Card } from "@/components/ui";

/** Estado bloqueante acionável quando as categorias não carregam ou ainda não existem na obra. */
export function CategoryEmptyState({
  workId,
  hasError,
  isOwner,
}: {
  workId: string;
  hasError: boolean;
  isOwner: boolean;
}) {
  const router = useRouter();

  return (
    <Card className="grid gap-3 p-4 sm:p-5" role="note">
      <p className="text-sm font-semibold text-[var(--text)]">
        {hasError
          ? "Não foi possível carregar as categorias desta obra."
          : isOwner
            ? "Esta obra ainda não tem categorias."
            : "Esta obra ainda não tem categorias. Peça ao dono da obra para criar uma."}
      </p>
      <p className="text-sm text-[var(--muted)]">
        {hasError
          ? "Confira sua conexão e tente carregar novamente antes de lançar a despesa."
          : isOwner
            ? "Crie ao menos uma categoria para classificar a despesa e liberar o lançamento."
            : "Assim que houver uma categoria cadastrada, você poderá lançar despesas normalmente."}
      </p>
      <div className="flex flex-wrap gap-2">
        {hasError ? (
          <Button onClick={() => router.refresh()} type="button" variant="primary">
            Tentar novamente
          </Button>
        ) : isOwner ? (
          <Link className="ui-button ui-button-primary" href={`/obras/${workId}/categorias`}>
            Criar categoria
          </Link>
        ) : null}
        <Link className="ui-button ui-button-secondary" href={`/obras/${workId}/despesas`}>
          Voltar para despesas
        </Link>
      </div>
    </Card>
  );
}
