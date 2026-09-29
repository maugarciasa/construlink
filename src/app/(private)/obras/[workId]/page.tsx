import Link from "next/link";
import { notFound } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { AssistantEntry } from "@/modules/assistant/assistant-entry";
import { DashboardOverview } from "@/modules/dashboard/dashboard-overview";
import { fetchFinancialSummary } from "@/modules/dashboard/summary";

export default async function WorkOverviewPage({ params }: { params: Promise<{ workId: string }> }) {
  const { workId } = await params;
  const supabase = await createSupabaseServerClient();
  const { data: work, error } = await supabase
    .from("works")
    .select("id, name")
    .eq("id", workId)
    .maybeSingle();
  if (error || !work) notFound();

  let summary;
  try {
    summary = await fetchFinancialSummary(supabase, work.id);
  } catch {
    return (
      <section aria-labelledby="dashboard-unavailable-title" className="dashboard-panel dashboard-error-panel">
        <p className="dashboard-eyebrow">Resumo financeiro temporariamente indisponível</p>
        <h1 id="dashboard-unavailable-title">{work.name}</h1>
        <p>Não foi possível carregar o snapshot financeiro. Os lançamentos não foram alterados.</p>
        <div className="dashboard-actions">
          <Link className="dashboard-secondary-action" href={`/obras/${work.id}/orcamento`}>Abrir orçamento</Link>
          <Link className="dashboard-secondary-action" href={`/configuracoes?workId=${work.id}`}>Configurações da obra</Link>
        </div>
      </section>
    );
  }

  return (
    <>
      <DashboardOverview workId={work.id} workName={work.name} summary={summary} />
      <AssistantEntry workId={work.id} />
    </>
  );
}
