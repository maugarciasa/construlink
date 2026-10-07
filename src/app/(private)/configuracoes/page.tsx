import { redirect } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { ClassificationManager } from "@/modules/works/classification-manager";
import { WorkForm } from "@/modules/works/work-form";
import { WorkSelector } from "@/modules/works/work-selector";
import { InitialSetupRepair } from "@/modules/works/setup-repair";
import { WorkLifecycle } from "@/modules/works/work-lifecycle";
import { initialFeatures, type WorkFeature } from "@/modules/works/defaults";

type PageProps = { searchParams: Promise<{ workId?: string }> };

function workFormValues(
  work: {
    id: string;
    version: number;
    name: string;
    characteristics: unknown;
  },
  dbEnvironments: Array<{ id: string; name: string; archived_at: string | null }>,
) {
  const value = work.characteristics && typeof work.characteristics === "object" && !Array.isArray(work.characteristics)
    ? work.characteristics as Record<string, unknown>
    : {};
  const lot = value.lot && typeof value.lot === "object" && !Array.isArray(value.lot)
    ? value.lot as Record<string, unknown>
    : {};
  const sourceFeatures = value.features && typeof value.features === "object" && !Array.isArray(value.features)
    ? value.features as Record<string, unknown>
    : {};
  const features = Object.fromEntries(
    Object.keys(initialFeatures).map((key) => [key, sourceFeatures[key] === true]),
  ) as Partial<Record<WorkFeature, boolean>>;

  const activeDbEnvs = dbEnvironments.filter((e) => !e.archived_at).map((e) => e.name);
  const initialEnvs = Array.isArray(value.initialEnvironmentNames)
    ? value.initialEnvironmentNames.filter((name): name is string => typeof name === "string")
    : [];
  const environmentNames = activeDbEnvs.length > 0 ? activeDbEnvs : initialEnvs;

  return {
    id: work.id,
    version: work.version,
    name: work.name,
    buildingType: typeof value.buildingType === "string" ? value.buildingType : "Residência térrea",
    lotWidthM: String(lot.widthM ?? ""),
    lotLengthM: String(lot.lengthM ?? ""),
    features,
    environmentNames,
  };
}

export default async function SettingsPage({ searchParams }: PageProps) {
  const { workId } = await searchParams;
  const supabase = await createSupabaseServerClient();
  const { data: works, error: worksError } = await supabase.from("works").select("id, name").neq("status", "archived").order("created_at", { ascending: false });
  if (worksError) return <div className="rounded-xl border border-[var(--danger)] bg-[var(--surface)] p-4 text-sm font-medium text-[var(--danger)]" role="alert">Não foi possível carregar as configurações.</div>;
  if (!works?.length) redirect("/obras/nova");
  const selectedId = works.some((work) => work.id === workId) ? workId! : works[0].id;
  const { data: work } = await supabase
    .from("works")
    .select("id, name, version, characteristics")
    .eq("id", selectedId)
    .maybeSingle();
  if (!work) redirect("/obras");

  const [stages, categories, environments] = await Promise.all([
    supabase.from("stages").select("id, name, status, planned_start_on, planned_end_on, archived_at").eq("work_id", work.id).order("sort_order"),
    supabase.from("categories").select("id, name, domain, archived_at").eq("work_id", work.id).order("sort_order"),
    supabase.from("environments").select("id, name, archived_at").eq("work_id", work.id).order("sort_order"),
  ]);

  return (
    <div className="grid gap-8 max-w-5xl mx-auto w-full">
      <div className="flex items-center gap-2">
        <Link
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--muted)] hover:text-[var(--accent)] transition"
          href={`/obras/${work.id}`}
        >
          <ArrowLeft size={14} />
          <span>Voltar para painel de {work.name}</span>
        </Link>
      </div>

      <div className="ui-page-header">
        <div>
          <p className="ui-page-eyebrow">Parâmetros & Classificações</p>
          <h1 className="ui-page-title">Configurações da Obra</h1>
          <p className="ui-page-description">
            Gerencie os dados cadastrais, dimensões do lote, etapas de cronograma, categorias orçamentárias e ambientes.
          </p>
        </div>
        <div className="ui-page-actions">
          <WorkSelector selectedId={work.id} works={works} />
        </div>
      </div>

      <section className="grid gap-4">
        <h2 className="text-xl font-bold tracking-tight text-[var(--text)]">Dados gerais do projeto</h2>
        <WorkForm work={workFormValues(work, environments.data ?? [])} />
      </section>

      <InitialSetupRepair workId={work.id} />
      <ClassificationManager workId={work.id} kind="stage" items={stages.data ?? []} />
      <ClassificationManager workId={work.id} kind="category" items={categories.data ?? []} />
      <ClassificationManager workId={work.id} kind="environment" items={environments.data ?? []} />

      <WorkLifecycle workId={work.id} workName={work.name} />
    </div>
  );
}

