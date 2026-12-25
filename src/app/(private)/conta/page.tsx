import Link from "next/link";
import { Download } from "lucide-react";
import { ThemeChoice } from "@/components/layout/theme-choice";
import { Card } from "@/components/ui";
import { getAuthUser } from "@/lib/supabase/server";
import { DeleteAccountForm } from "@/modules/account/delete-account-form";
import { InstallGuideCard } from "@/modules/pwa/install-guide-card";
import { VERSAO } from "@/lib/versao";

export const metadata = { title: "Minha conta" };

export default async function AccountPage() {
  const { data } = await getAuthUser();

  return (
    <div className="grid gap-8">
      <div className="ui-page-header">
        <div>
          <p className="ui-page-eyebrow">Conta</p>
          <h1 className="ui-page-title">Minha conta</h1>
          <p className="ui-page-description">{data.user?.email}</p>
        </div>
      </div>

      <InstallGuideCard />

      <Card className="grid gap-3">
        <h2 className="text-base font-bold">Tema</h2>
        <ThemeChoice />
      </Card>

      <Card className="grid gap-3">
        <h2 className="text-base font-bold">Exportar meus dados</h2>
        <p className="text-sm text-[var(--muted)]">
          Baixe um arquivo JSON com suas obras, categorias, despesas, orçamento, profissionais e convites. As fotos das notas não entram; baixe cada uma na despesa.
        </p>
        {/* plain <a>: a route handler download, not a page navigation */}
        <a className="ui-button ui-button-secondary w-fit" download href="/api/conta/exportar">
          <Download aria-hidden="true" size={15} />
          <span>Baixar meus dados</span>
        </a>
      </Card>

      <Card className="grid gap-3">
        <h2 className="text-base font-bold">Excluir minha conta</h2>
        <p className="text-sm text-[var(--muted)]">
          Apaga na hora sua conta e tudo o que ela guarda. Quem você convidou perde o acesso. Confirme com a sua senha.
        </p>
        <DeleteAccountForm />
      </Card>

      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-sm text-[var(--muted)]">
        <p>
          Como seus dados são tratados: <Link className="font-semibold text-[var(--accent)] hover:underline" href="/privacidade">política de privacidade</Link>.
        </p>
        <span className="text-xs font-mono tabular-nums text-[var(--muted)]">v{VERSAO}</span>
      </div>
    </div>
  );
}
