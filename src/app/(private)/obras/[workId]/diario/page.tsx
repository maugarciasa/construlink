import { Disclosure, EmptyState } from "@/components/ui";
import { todayISO } from "@/lib/format";
import { DiaryForm } from "@/modules/diary/diary-form";
import { DiaryList } from "@/modules/diary/diary-list";
import { listDiary } from "@/modules/diary/service";
import { signedWorkFileUrls } from "@/modules/documents/work-files";
import { loadWorkData } from "@/modules/works/queries";

export const metadata = { title: "Diário" };

export default async function DiaryPage({ params }: { params: Promise<{ workId: string }> }) {
  const { workId } = await params;
  const { work, role, db, data: result } = await loadWorkData(workId, (db) => listDiary(db, workId));
  const active = work.status === "active";
  const canWrite = active && (role === "owner" || role === "launcher");
  const entries = result.ok ? result.data : [];
  // só caminhos que a consulta (já filtrada pela RLS) devolveu
  const urls = await signedWorkFileUrls(db, entries.flatMap((e) => e.photos.map((p) => p.path)), 300);

  return (
    <div className="grid gap-6">
      <div>
        <p className="ui-page-eyebrow">{work.name}</p>
        <h1 className="ui-page-title">Diário</h1>
        <p className="ui-page-description">
          {role === "launcher" ? "Registros que você fez nesta obra." : "O que foi feito a cada dia, com fotos."}
        </p>
      </div>
      {canWrite ? (
        <div className="max-w-xl">
          <Disclosure open={result.ok && entries.length === 0} title="Novo registro">
            <DiaryForm today={todayISO()} workId={work.id} />
          </Disclosure>
        </div>
      ) : null}
      {!result.ok ? (
        <p className="text-sm text-[var(--danger-text)]" role="alert">{result.error}</p>
      ) : entries.length === 0 ? (
        <EmptyState
          description={canWrite ? "Anote o que foi feito hoje e anexe fotos." : "Ainda não há registros nesta obra."}
          title="Nenhum registro ainda"
        />
      ) : (
        <DiaryList canDelete={active && role === "owner"} entries={entries} urls={urls} workId={work.id} />
      )}
    </div>
  );
}
