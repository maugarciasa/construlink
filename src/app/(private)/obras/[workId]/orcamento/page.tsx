import Link from "next/link";
import { notFound } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { BudgetWorkspace } from "@/modules/budget/budget-workspace";
import { listCostReferenceDataAction } from "@/modules/references/actions";
import {
  budgetSnapshotSchema,
  forecastSnapshotSchema,
  type BudgetVersion,
  type ForecastVersion,
} from "@/modules/budget/schema";
import "@/modules/budget/budget.css";

type PageProps = {
  params: Promise<{ workId: string }>;
  searchParams: Promise<{ draft?: string; forecast?: string }>;
};

function dateInTimezone(timezone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const part = (type: string) => parts.find((value) => value.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function LoadFailure() {
  return (
    <section className="budget-section" role="alert">
      <h1 className="budget-section-title">Não foi possível carregar o orçamento</h1>
      <p>Atualize a página. Se o problema persistir, tente novamente mais tarde.</p>
    </section>
  );
}

export default async function BudgetPage({ params, searchParams }: PageProps) {
  const [{ workId }, query] = await Promise.all([params, searchParams]);
  const supabase = await createSupabaseServerClient();
  const { data: work, error: workError } = await supabase
    .from("works")
    .select("id, timezone")
    .eq("id", workId)
    .maybeSingle();
  if (workError || !work) notFound();

  const [budgetResult, forecastResult, categoriesResult, stagesResult, environmentsResult, scopeResult, referenceData] = await Promise.all([
    supabase.rpc("budget_snapshot", { p_work_id: workId }),
    supabase.rpc("forecast_snapshot", { p_work_id: workId }),
    supabase.from("categories").select("id, name, domain").eq("work_id", workId).is("archived_at", null).order("sort_order"),
    supabase.from("stages").select("id, name").eq("work_id", workId).is("archived_at", null).order("sort_order"),
    supabase.from("environments").select("id, name").eq("work_id", workId).is("archived_at", null).order("sort_order"),
    supabase.from("scope_items").select("id, name, unit").eq("work_id", workId).is("archived_at", null).order("created_at"),
    listCostReferenceDataAction(workId),
  ]);
  if ([budgetResult.error, forecastResult.error, categoriesResult.error, stagesResult.error, environmentsResult.error, scopeResult.error].some(Boolean)) {
    return <LoadFailure />;
  }

  // budget_snapshot already returns each line's frozen reference; no row-capped side query.
  const budget = budgetSnapshotSchema.safeParse(budgetResult.data);
  const forecast = forecastSnapshotSchema.safeParse(forecastResult.data);
  if (!budget.success || !forecast.success) return <LoadFailure />;

  const drafts = budget.data.versions.filter((version) => version.status === "draft");
  const forecastDrafts = forecast.data.versions.filter((version) => version.status === "draft");
  const draft: BudgetVersion | undefined = drafts.find((version) => version.id === query.draft) ?? drafts[0];
  const forecastDraft: ForecastVersion | undefined = forecastDrafts.find((version) => version.id === query.forecast) ?? forecastDrafts[0];

  return (
    <div className="grid gap-6">
      <nav aria-label="Navegação da obra" className="budget-breadcrumb">
        <Link href={`/obras/${workId}`}>Visão geral da obra</Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page">Orçamento</span>
      </nav>
      <BudgetWorkspace
        budget={budget.data}
        categories={categoriesResult.data ?? []}
        draft={draft}
        environments={environmentsResult.data ?? []}
        forecast={forecast.data}
        forecastDraft={forecastDraft}
        referenceLoadError={!referenceData.ok}
        referenceVersions={referenceData.versions}
        scopeItems={scopeResult.data ?? []}
        stages={stagesResult.data ?? []}
        today={dateInTimezone(work.timezone)}
        workId={workId}
      />
    </div>
  );
}
