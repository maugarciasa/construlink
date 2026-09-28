import Link from "next/link";
import { notFound } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function WorkOverviewPage({ params }: { params: Promise<{ workId: string }> }) {
  const { workId } = await params;
  const supabase = await createSupabaseServerClient();
  const { data: work, error } = await supabase
    .from("works")
    .select("id, name, status, characteristics, version, updated_at")
    .eq("id", workId)
    .maybeSingle();
  if (error || !work) notFound();
  const characteristics = work.characteristics && typeof work.characteristics === "object" && !Array.isArray(work.characteristics)
    ? work.characteristics
    : {};
  const lot = characteristics.lot && typeof characteristics.lot === "object" && !Array.isArray(characteristics.lot)
    ? characteristics.lot
    : {};

  return (
    <>
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="grid gap-2">
          <p className="text-sm text-slate-600">Visão geral da obra</p>
          <h1 className="text-3xl font-semibold">{work.name}</h1>
          <p>{characteristics.buildingType ?? "Tipo de residência não definido"}</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Link className="rounded border px-4 py-2" href={`/obras/${work.id}/orcamento`}>Orçamento</Link>
          <Link className="rounded border px-4 py-2" href={`/configuracoes?workId=${work.id}`}>Editar obra</Link>
        </div>
      </header>
      <section aria-label="Configuração cadastrada" className="grid gap-4 rounded border p-5 sm:grid-cols-2">
        <div>
          <h2 className="font-semibold">Terreno</h2>
          <p>{lot.widthM ?? "—"} × {lot.lengthM ?? "—"} m</p>
        </div>
        <div>
          <h2 className="font-semibold">Orçamento</h2>
          <p>Não definido</p>
        </div>
        <div>
          <h2 className="font-semibold">Custos reconhecidos</h2>
          <p>Nenhum lançamento</p>
        </div>
        <div>
          <h2 className="font-semibold">Status</h2>
          <p>{work.status === "active" ? "Ativa" : work.status}</p>
        </div>
      </section>
      <p className="text-sm text-slate-600">Os indicadores financeiros aparecem após os primeiros registros.</p>
    </>
  );
}
