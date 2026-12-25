import { Badge, Card, CardContent, type BadgeVariant } from "@/components/ui";
import { formatDateBR } from "@/lib/format";
import { DeletePhase } from "./delete-phase";
import { EditPhase } from "./edit-phase";
import { phaseStatus, type PhaseStatus } from "./phase-status";
import type { Phase } from "./service";

const STATUS: Record<PhaseStatus, { label: string; variant: BadgeVariant }> = {
  done: { label: "Concluída", variant: "success" },
  late: { label: "Atrasada", variant: "danger" },
  running: { label: "Em andamento", variant: "info" },
  planned: { label: "Planejada", variant: "outline" },
};

const short = (iso: string) => formatDateBR(iso).slice(0, 5);

/** Server Component: `today` vem de todayISO() na página. */
export function PhaseList({ workId, phases, today, canEdit }: { workId: string; phases: Phase[]; today: string; canEdit: boolean }) {
  return (
    <ul className="grid gap-3">
      {phases.map((phase) => {
        const status = STATUS[phaseStatus(phase, today)];
        return (
          <li key={phase.id}>
            <Card>
              <CardContent>
                <div className="flex items-start justify-between gap-3">
                  <div className="grid gap-1.5">
                    <h2 className="ui-card-title break-words">{phase.name}</h2>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant={status.variant}>{status.label}</Badge>
                      <span className="text-sm text-[var(--muted)]">{short(phase.plannedStart)} – {short(phase.plannedEnd)}</span>
                    </div>
                  </div>
                  {canEdit ? <DeletePhase id={phase.id} name={phase.name} workId={workId} /> : null}
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <progress aria-label={`Andamento de ${phase.name}`} className="budget-progress grow basis-24" max={100} value={phase.percentDone} />
                  <span className="w-11 shrink-0 whitespace-nowrap text-right text-sm tabular-nums">{phase.percentDone}%</span>
                </div>
                {canEdit ? <EditPhase phase={phase} workId={workId} /> : null}
              </CardContent>
            </Card>
          </li>
        );
      })}
    </ul>
  );
}
