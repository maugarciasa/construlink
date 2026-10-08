"use client";

import Link from "next/link";
import { Button } from "@/components/ui";
import { StatusPage } from "@/components/ui/status-page";

export default function ErrorPage({ retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <StatusPage title="Algo deu errado" description="Não foi possível carregar esta página. Seus dados continuam salvos.">
      <Button onClick={() => retry()} type="button" variant="primary">Tentar de novo</Button>
      <Link className="ui-button ui-button-secondary" href="/obras">Ir para suas obras</Link>
    </StatusPage>
  );
}
