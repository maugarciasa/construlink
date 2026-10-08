import Link from "next/link";
import { StatusPage } from "@/components/ui/status-page";

export default function NotFound() {
  return (
    <StatusPage title="Página não encontrada" description="O endereço não existe ou a obra foi removida.">
      <Link className="ui-button ui-button-primary" href="/obras">Ir para suas obras</Link>
    </StatusPage>
  );
}
