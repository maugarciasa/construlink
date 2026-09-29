import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ChevronLeft, FolderArchive } from "lucide-react";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { documentLibrarySettingsSnapshotSchema, documentLibrarySnapshotSchema } from "@/modules/documents/library-schemas";
import { LibraryPanel } from "@/modules/documents/library-panel";

export const dynamic = "force-dynamic";

type LibrarySnapshotRpc = {
  rpc(name: string, args: { p_work_id: string }): Promise<{
    data: unknown;
    error: { code?: string; message?: string } | null;
  }>;
};

export default async function DocumentLibraryPage({ params }: { params: Promise<{ workId: string }> }) {
  const { workId } = await params;
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) redirect("/entrar");

  const { data: work } = await supabase.from("works").select("id, name").eq("id", workId).maybeSingle();
  if (!work) notFound();

  const client = supabase as unknown as LibrarySnapshotRpc;
  const [snapshotResult, settingsResult, stagesResult, environmentsResult, counterpartiesResult] = await Promise.all([
    client.rpc("document_library_snapshot", { p_work_id: work.id }),
    client.rpc("document_library_settings_snapshot", { p_work_id: work.id }),
    supabase.from("stages").select("id, name, archived_at").eq("work_id", work.id).order("sort_order").order("name"),
    supabase.from("environments").select("id, name, archived_at").eq("work_id", work.id).order("sort_order").order("name"),
    supabase.from("counterparties").select("id, name, archived_at").eq("work_id", work.id).order("name"),
  ]);
  const { data, error } = snapshotResult;
  if (error) throw new Error("Não foi possível carregar a biblioteca privada desta obra.");
  const snapshot = documentLibrarySnapshotSchema.safeParse(data);
  if (!snapshot.success) throw new Error("A biblioteca retornou metadados inválidos.");
  if (settingsResult.error || stagesResult.error || environmentsResult.error || counterpartiesResult.error) {
    throw new Error("Não foi possível carregar os filtros e alertas da biblioteca.");
  }
  const settings = documentLibrarySettingsSnapshotSchema.safeParse(settingsResult.data);
  if (!settings.success) throw new Error("A biblioteca retornou configurações inválidas.");

  const uploadConfigured = /^[0-9a-f]{64}$/i.test(process.env.CONSTRULINK_DOCUMENT_VERIFIER_SECRET ?? "");

  return (
    <div className="mx-auto grid w-full max-w-6xl gap-6">
      <div>
        <Link className="mb-4 inline-flex items-center gap-1 text-sm font-medium text-[var(--muted)] hover:text-[var(--text)]" href={`/obras/${work.id}`}>
          <ChevronLeft aria-hidden="true" size={16} />Voltar à obra
        </Link>
        <div className="flex items-start gap-3">
          <span className="mt-1 rounded-xl bg-[var(--accent-soft)] p-2.5 text-[var(--accent)]"><FolderArchive aria-hidden="true" size={20} /></span>
          <div>
            <p className="text-sm font-semibold text-[var(--accent)]">{work.name}</p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">Biblioteca de documentos</h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-[var(--muted)]">Plantas, contratos, notas, garantias e outros arquivos privados, com histórico de versões por obra.</p>
          </div>
        </div>
      </div>
      <LibraryPanel
        workId={work.id}
        items={snapshot.data}
        noticeWindowDays={settings.data.warrantyNoticeWindowDays}
        asOfDate={settings.data.asOfDate}
        stages={stagesResult.data ?? []}
        environments={environmentsResult.data ?? []}
        counterparties={counterpartiesResult.data ?? []}
        uploadConfigured={uploadConfigured}
      />
    </div>
  );
}
