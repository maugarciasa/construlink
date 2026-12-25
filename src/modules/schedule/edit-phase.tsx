"use client";

import { InlineEdit } from "@/modules/shared/inline-edit";
import { PhaseForm } from "./phase-form";
import type { Phase } from "./service";

export function EditPhase({ workId, phase }: { workId: string; phase: Phase }) {
  return (
    <InlineEdit name={`fase ${phase.name}`} savedMessage="Fase salva.">
      {(onSaved) => <PhaseForm onSaved={onSaved} phase={phase} workId={workId} />}
    </InlineEdit>
  );
}
