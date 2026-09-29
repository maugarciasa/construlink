import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ChevronLeft, HardHat } from "lucide-react";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { ProgressPanel } from "@/modules/progress/progress-panel";
import { getConstructionProgress } from "@/modules/progress/workflows";
import { z } from "zod";

export const dynamic = "force-dynamic";

export default async function ConstructionProgressPage({ params }: { params: Promise<{ workId: string }> }) {
  const { workId: inputWorkId } = await params;
  const parsedWorkId = z.uuid().safeParse(inputWorkId);
  if (!parsedWorkId.success) notFound();

  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) redirect("/entrar");
  const { data: work } = await supabase.from("works").select("id, name").eq("id", parsedWorkId.data).maybeSingle();
  if (!work) notFound();

  let progress;
  try {
    progress = await getConstructionProgress(supabase, work.id);
  } catch {
    throw new Error("Não foi possível carregar a evolução desta obra.");
  }

  return (
    <div className="mx-auto grid w-full max-w-6xl gap-6">
      <div>
        <Link className="mb-4 inline-flex min-h-9 items-center gap-1 text-sm font-medium text-[var(--muted)] hover:text-[var(--text)]" href={`/obras/${work.id}`}>
          <ChevronLeft aria-hidden="true" size={16} />Voltar à obra
        </Link>
        <div className="flex items-start gap-3">
          <span className="mt-1 rounded-xl bg-[var(--accent-soft)] p-2.5 text-[var(--accent)]"><HardHat aria-hidden="true" size={20} /></span>
          <div>
            <p className="text-sm font-semibold text-[var(--accent)]">{work.name}</p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">Evolução da obra</h1>
            <p className="mt-2 max-w-2xl text-sm text-[var(--muted)]">Registre o avanço que você observou. Datas reais e percentuais ficam no histórico da obra.</p>
          </div>
        </div>
      </div>
      <ProgressPanel workId={work.id} {...progress} />
    </div>
  );
}
