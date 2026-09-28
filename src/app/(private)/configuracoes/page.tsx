import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { ClassificationManager } from "@/modules/works/classification-manager";
import { WorkForm } from "@/modules/works/work-form";
import { WorkSelector } from "@/modules/works/work-selector";
import { InitialSetupRepair } from "@/modules/works/setup-repair";
import { initialFeatures, type WorkFeature } from "@/modules/works/defaults";

type PageProps = { searchParams: Promise<{ workId?: string }> };

function workFormValues(work: {
  id: string;
  version: number;
  name: string;
  characteristics: unknown;
}) {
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
  return {
    id: work.id,
    version: work.version,
    name: work.name,
    buildingType: typeof value.buildingType === "string" ? value.buildingType : "Residência térrea",
    lotWidthM: String(lot.widthM ?? ""),
    lotLengthM: String(lot.lengthM ?? ""),
    features,
    environmentNames: Array.isArray(value.initialEnvironmentNames)
      ? value.initialEnvironmentNames.filter((name): name is string => typeof name === "string")
      : [],
  };
}

export default async function SettingsPage({ searchParams }: PageProps) {
  const { workId } = await searchParams;
  const supabase = await createSupabaseServerClient();
  const { data: works, error: worksError } = await supabase.from("works").select("id, name").order("created_at", { ascending: false });
  if (worksError) return <p role="alert">Não foi possível carregar as configurações.</p>;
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
    <>
      <header className="grid gap-2">
        <h1 className="text-3xl font-semibold">Configurações</h1>
        <WorkSelector selectedId={work.id} works={works} />
      </header>
      <section className="grid gap-4">
        <h2 className="text-xl font-semibold">Dados gerais</h2>
        <WorkForm work={workFormValues(work)} />
      </section>
      <InitialSetupRepair workId={work.id} />
      <ClassificationManager workId={work.id} kind="stage" items={stages.data ?? []} />
      <ClassificationManager workId={work.id} kind="category" items={categories.data ?? []} />
      <ClassificationManager workId={work.id} kind="environment" items={environments.data ?? []} />
    </>
  );
}
