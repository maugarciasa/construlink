import Link from "next/link";
import { notFound } from "next/navigation";
import { randomUUID } from "node:crypto";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { ExpenseForm } from "@/modules/finance/components/daily-workflows";
import "@/modules/finance/finance.css";

function civilToday(timezone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const part = (key: string) => parts.find((item) => item.type === key)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

export default async function NewExpensePage({ params }: { params: Promise<{ workId: string }> }) {
  const { workId } = await params;
  const supabase = await createSupabaseServerClient();
  const [workResult, scopesResult, partiesResult, accountsResult, environmentsResult, categoriesResult] = await Promise.all([
    supabase.from("works").select("id,name,timezone").eq("id", workId).maybeSingle(),
    supabase.from("scope_items").select("id,name,unit,environment_id").eq("work_id", workId).is("archived_at", null).order("created_at"),
    supabase.from("counterparties").select("id,name").eq("work_id", workId).is("archived_at", null).order("name"),
    supabase.from("financial_accounts").select("id,name").eq("work_id", workId).is("archived_at", null).order("name"),
    supabase.from("environments").select("id,name").eq("work_id", workId).is("archived_at", null).order("sort_order"),
    supabase.from("categories").select("id,name").eq("work_id", workId).is("archived_at", null).order("sort_order"),
  ]);
  const work = workResult.data;
  if (workResult.error || !work) notFound();
  if (scopesResult.error || partiesResult.error || accountsResult.error || environmentsResult.error || categoriesResult.error) {
    return <section className="finance-page" role="alert"><h1>Não foi possível abrir o formulário</h1><p>Atualize a página e tente novamente. Nenhum lançamento foi alterado.</p></section>;
  }

  return (
    <div className="finance-page">
      <nav aria-label="Navegação da obra" className="finance-breadcrumb"><Link href={`/obras/${workId}`}>{work.name}</Link><span aria-hidden="true">/</span><Link href={`/obras/${workId}/financeiro`}>Financeiro</Link><span aria-hidden="true">/</span><span aria-current="page">Nova despesa</span></nav>
      <header className="finance-page-header"><div><span className="finance-eyebrow">Novo lançamento</span><h1>Registrar despesa</h1><p>A operação cria obrigação, itens, reconhecimento e pagamento opcional em uma única transação. Você pode escanear notas e comprovantes com IA para preenchimento rápido.</p></div></header>
      {!(accountsResult.data ?? []).length ? <div className="finance-warning">Para marcar como paga agora, cadastre uma conta e registre a origem dos recursos. Também é possível registrar a despesa sem pagamento.</div> : null}
      <ExpenseForm
        accounts={accountsResult.data ?? []}
        categories={categoriesResult.data ?? []}
        counterparties={partiesResult.data ?? []}
        environments={environmentsResult.data ?? []}
        idempotencyKey={randomUUID()}
        scopeItems={scopesResult.data ?? []}
        today={civilToday(work.timezone)}
        workId={workId}
      />
      <Link className="ui-button ui-button-secondary w-fit" href={`/obras/${workId}/financeiro`}>Voltar ao financeiro</Link>
    </div>
  );
}
