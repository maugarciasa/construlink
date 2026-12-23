import { notFound } from "next/navigation";
import { Disclosure, EmptyState } from "@/components/ui";
import { formatDateBR, todayISO } from "@/lib/format";
import { PhaseForm } from "@/modules/schedule/phase-form";
import { PhaseList } from "@/modules/schedule/phase-list";
import { listPhases } from "@/modules/schedule/service";
import { loadWorkData } from "@/modules/works/queries";

export const metadata = { title: "Cronograma" };

export default async function SchedulePage({ params }: { params: Promise<{ workId: string }> }) {
  const { workId } = await params;
  const { work, role, data: result } = await loadWorkData(workId, (db) => listPhases(db, workId));
  if (role === "launcher") notFound();
  const canEdit = role === "owner" && work.status === "active";
  const phases = result.ok ? result.data : [];

  return (
    <div className="grid gap-6">
      <div>
        <p className="ui-page-eyebrow">{work.name}</p>
        <h1 className="ui-page-title">Cronograma</h1>
        <p className="ui-page-description">
          Fases da obra com data prevista e andamento.
          {work.expected_end_on ? ` Previsão de término da obra: ${formatDateBR(work.expected_end_on)}.` : ""}
        </p>
      </div>
      {canEdit ? (
        <div className="max-w-xl">
          <Disclosure open={result.ok && phases.length === 0} title="Nova fase">
            <PhaseForm names={phases.map((p) => p.name)} workId={work.id} />
          </Disclosure>
        </div>
      ) : null}
      {!result.ok ? (
        <p className="text-sm text-[var(--danger-text)]" role="alert">{result.error}</p>
      ) : phases.length === 0 ? (
        <EmptyState
          description={canEdit ? "Cadastre as fases da obra, como fundação, alvenaria e acabamento." : "Ainda não há fases cadastradas nesta obra."}
          title="Nenhuma fase ainda"
        />
      ) : (
        <PhaseList canDelete={canEdit} phases={phases} today={todayISO()} workId={work.id} />
      )}
    </div>
  );
}
