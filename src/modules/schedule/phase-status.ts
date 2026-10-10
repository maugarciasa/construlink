export type PhaseStatus = "done" | "late" | "running" | "planned";

export function phaseStatus(phase: { plannedStart: string; plannedEnd: string; percentDone: number }, today: string): PhaseStatus {
  if (phase.percentDone >= 100) return "done";
  if (phase.plannedEnd < today) return "late";
  if (phase.plannedStart <= today) return "running";
  return "planned";
}
