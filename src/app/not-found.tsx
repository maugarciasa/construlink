import Link from "next/link";
import { StatusPage } from "@/components/ui/status-page";

export const metadata = { title: "Página não encontrada" };

export default function NotFound() {
  return (
    <main className="mx-auto grid min-h-dvh w-full max-w-xl content-center p-4">
      <StatusPage title="Página não encontrada" description="O endereço não existe ou foi alterado.">
        <Link className="ui-button ui-button-primary" href="/">Ir para o início</Link>
      </StatusPage>
    </main>
  );
}
