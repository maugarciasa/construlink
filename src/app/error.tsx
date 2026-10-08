"use client";

import Link from "next/link";
import { Button } from "@/components/ui";
import { StatusPage } from "@/components/ui/status-page";

export default function ErrorPage({ retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <main className="mx-auto grid min-h-dvh w-full max-w-xl content-center p-4">
      <StatusPage title="Algo deu errado" description="Não foi possível carregar esta página. Tente de novo em instantes.">
        <Button onClick={() => retry()} type="button" variant="primary">Tentar de novo</Button>
        <Link className="ui-button ui-button-secondary" href="/">Ir para o início</Link>
      </StatusPage>
    </main>
  );
}
