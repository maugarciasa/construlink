import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ChevronLeft, FileCheck2 } from "lucide-react";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { ReceiptUploader } from "@/modules/documents/receipt-uploader";

export const dynamic = "force-dynamic";

export default async function ReceiptsPage({ params }: { params: Promise<{ workId: string }> }) {
  const { workId } = await params;
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) redirect("/entrar");

  const { data: work } = await supabase.from("works").select("id, name").eq("id", workId).maybeSingle();
  if (!work) notFound();
  const { data: rows, error } = await supabase.from("documents")
    .select("id, original_filename, created_at")
    .eq("work_id", work.id)
    .eq("status", "ready")
    .order("created_at", { ascending: false });
  if (error) throw new Error("Não foi possível carregar os comprovantes desta obra.");

  const documents = (rows ?? []).map(({ id, original_filename, created_at }) => ({
    id,
    filename: original_filename,
    createdAt: created_at,
  }));

  return (
    <div className="mx-auto grid w-full max-w-5xl gap-6">
      <div>
        <Link className="mb-4 inline-flex items-center gap-1 text-sm font-medium text-[var(--muted)] hover:text-[var(--text)]" href={`/obras/${work.id}`}>
          <ChevronLeft aria-hidden="true" size={16} />Voltar à obra
        </Link>
        <div className="flex items-start gap-3">
          <span className="mt-1 rounded-xl bg-[var(--accent-soft)] p-2.5 text-[var(--accent)]"><FileCheck2 aria-hidden="true" size={20} /></span>
          <div>
            <p className="text-sm font-semibold text-[var(--accent)]">{work.name}</p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">Comprovantes</h1>
            <p className="mt-2 max-w-2xl text-sm text-[var(--muted)]">Guarde notas e comprovantes da construção em arquivos privados da obra.</p>
          </div>
        </div>
      </div>
      <ReceiptUploader documents={documents} workId={work.id} />
    </div>
  );
}

