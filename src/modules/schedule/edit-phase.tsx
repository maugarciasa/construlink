"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui";
import { showNotice } from "@/modules/shared/notice";
import { PhaseForm } from "./phase-form";
import type { Phase } from "./service";

/** O formulário só existe na página enquanto está aberto: com várias fases, seriam dezenas de campos escondidos. */
export function EditPhase({ workId, phase }: { workId: string; phase: Phase }) {
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  return (
    <div className="mt-3 grid gap-3">
      <Button
        aria-expanded={open}
        aria-label={open ? `Cancelar edição de ${phase.name}` : `Editar fase ${phase.name}`}
        className="justify-self-start"
        onClick={() => setOpen(!open)}
        ref={toggle}
        type="button"
        variant="secondary"
      >
        {open ? "Cancelar" : "Editar"}
      </Button>
      {open ? (
        <PhaseForm
          onSaved={() => {
            toggle.current?.focus();
            setOpen(false);
            showNotice({ message: "Fase salva." });
          }}
          phase={phase}
          workId={workId}
        />
      ) : null}
    </div>
  );
}
