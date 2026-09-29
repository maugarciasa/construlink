import Link from "next/link";
import { notFound } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { ReferenceImporter } from "@/modules/references/reference-importer";

export default async function CostReferencesPage({ params }: { params: Promise<{ workId: string }> }) {
  const { workId } = await params;
  const supabase = await createSupabaseServerClient();
  const { data: work, error } = await supabase.from("works")
    .select("id,name")
    .eq("id", workId)
    .maybeSingle();
  if (error || !work) notFound();

  return (
    <div className="mx-auto grid w-full max-w-7xl gap-6">
      <nav aria-label="Navegação da obra" className="flex flex-wrap items-center gap-2 text-sm text-[var(--muted)]">
        <Link className="hover:text-[var(--text)]" href={`/obras/${workId}`}>{work.name}</Link>
        <span aria-hidden="true">/</span>
        <Link className="hover:text-[var(--text)]" href={`/obras/${workId}/orcamento`}>Orçamento</Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page" className="font-semibold text-[var(--text)]">Referências de custos</span>
      </nav>
      <header className="grid gap-2">
        <p className="text-xs font-bold uppercase tracking-[0.14em] text-[var(--accent)]">Consulta e comparação</p>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Referências de custos</h1>
        <p className="max-w-3xl text-sm text-[var(--muted)]">
          Importe tabelas CSV ou XLSX que você tenha direito de usar. As referências ficam separadas do orçamento e dos lançamentos financeiros.
        </p>
      </header>
      <ReferenceImporter workId={work.id} />
    </div>
  );
}
