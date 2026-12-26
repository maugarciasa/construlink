import { Disclosure, EmptyState, LoadError } from "@/components/ui";
import { todayISO } from "@/lib/format";
import { DiaryForm } from "@/modules/diary/diary-form";
import { DiaryList } from "@/modules/diary/diary-list";
import { listDiary } from "@/modules/diary/service";
import { signedWorkFileUrls, workFileObjects } from "@/modules/documents/work-files";
import { loadWorkData } from "@/modules/works/queries";

export const metadata = { title: "Diário" };

export default async function DiaryPage({ params }: { params: Promise<{ workId: string }> }) {
  const { workId } = await params;
  const { work, role, db, data: result } = await loadWorkData(workId, (db) => listDiary(db, workId));
  const active = work.status === "active";
  const canWrite = active && (role === "owner" || role === "launcher");
  const entries = result.ok ? result.data : [];
  // só caminhos que a consulta (já filtrada pela RLS) devolveu
  const urls = await signedWorkFileUrls(db, entries.flatMap((e) => e.photos.flatMap((p) => workFileObjects(p.path))));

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
        <LoadError>Não foi possível carregar o diário.</LoadError>
      ) : entries.length === 0 ? (
        <EmptyState
          description={canWrite ? "Anote o que foi feito hoje e anexe fotos." : "Ainda não há registros nesta obra."}
          title="Nenhum registro ainda"
        />
      ) : (
        <DiaryList canManage={active && role === "owner"} entries={entries} today={todayISO()} urls={urls} workId={work.id} />
      )}
    </div>
  );
}
