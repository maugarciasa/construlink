"use client";

import "./globals.css";
import { Button } from "@/components/ui";
import { StatusPage } from "@/components/ui/status-page";

// Erro no RootLayout: substitui o layout, por isso traz <html>/<body> e o CSS. Nunca mostra detalhe do erro.
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="pt-BR">
      <body>
        <main className="mx-auto grid min-h-dvh w-full max-w-xl content-center p-4">
          <p className="ui-page-eyebrow">Construlink</p>
          <StatusPage title="Algo deu errado" description="Não foi possível abrir o aplicativo. Tente de novo em instantes.">
            <Button onClick={() => retry()} type="button" variant="primary">Tentar de novo</Button>
          </StatusPage>
        </main>
      </body>
    </html>
  );
}
