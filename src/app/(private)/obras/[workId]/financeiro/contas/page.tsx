import Link from "next/link";
import { notFound } from "next/navigation";
import { randomUUID } from "node:crypto";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { formatCents } from "@/modules/dashboard/format";
import { fetchFinancialAccounts } from "@/modules/finance/activity";
import { FinancialAccountForm, FundingForm } from "@/modules/finance/components/daily-workflows";
import "@/modules/finance/finance.css";

function civilToday(timezone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const part = (key: string) => parts.find((item) => item.type === key)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

export default async function FinanceAccountsPage({ params }: { params: Promise<{ workId: string }> }) {
  const { workId } = await params;
  const supabase = await createSupabaseServerClient();
  const { data: work, error } = await supabase.from("works").select("id,name,timezone").eq("id", workId).maybeSingle();
  if (error || !work) notFound();
  let accounts;
  try {
    accounts = await fetchFinancialAccounts(supabase, workId);
  } catch {
    return <section className="finance-page" role="alert"><h1>Não foi possível consultar as contas</h1><p>Os saldos não foram alterados. Atualize e tente novamente.</p></section>;
  }

  return (
    <div className="finance-page">
      <nav aria-label="Navegação da obra" className="finance-breadcrumb"><Link href={`/obras/${workId}`}>{work.name}</Link><span aria-hidden="true">/</span><Link href={`/obras/${workId}/financeiro`}>Financeiro</Link><span aria-hidden="true">/</span><span aria-current="page">Contas</span></nav>
      <header className="finance-page-header"><div><span className="finance-eyebrow">Caixa da obra</span><h1>Contas e aportes</h1><p>Cadastre as contas usadas na construção e registre a origem dos recursos. Transferências entre contas não entram como custo.</p></div></header>
      <section aria-labelledby="accounts-title" className="finance-card">
        <div><span className="finance-eyebrow">Saldos consolidados</span><h2 id="accounts-title">Contas financeiras</h2></div>
        {accounts.length ? <div className="finance-account-list">{accounts.map((account) => <div className="finance-account-row" key={account.id}><span><strong>{account.name}</strong><span className="finance-help"> · {account.accountType === "checking" ? "Conta corrente" : account.accountType === "savings" ? "Poupança" : account.accountType === "cash" ? "Dinheiro" : account.accountType === "credit_card" ? "Cartão" : "Outra"}</span></span><strong>{formatCents(account.balanceCents)}</strong></div>)}</div> : <div className="finance-empty"><strong>Nenhuma conta cadastrada</strong><p>Cadastre uma conta para controlar entradas e pagamentos efetivos.</p></div>}
      </section>
      <section aria-labelledby="create-account-title" className="finance-page">
        <div><span className="finance-eyebrow">Cadastro</span><h2 id="create-account-title">Nova conta</h2></div>
        <FinancialAccountForm workId={workId} />
      </section>
      <section aria-labelledby="fund-account-title" className="finance-page">
        <div><span className="finance-eyebrow">Movimento de caixa</span><h2 id="fund-account-title">Registrar aporte</h2></div>
        <FundingForm key={workId} accounts={accounts} idempotencyKey={randomUUID()} today={civilToday(work.timezone)} workId={workId} />
      </section>
      <Link className="ui-button ui-button-secondary w-fit" href={`/obras/${workId}/financeiro`}>Voltar ao financeiro</Link>
    </div>
  );
}
