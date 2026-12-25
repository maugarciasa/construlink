"use client";

import { useId, useState, type ReactNode } from "react";
import { Button } from "@/components/ui";
import { showNotice } from "./notice";

/** Botão "Editar" que abre o formulário no lugar. O formulário só existe na página enquanto está aberto: numa lista, seriam dezenas de campos escondidos. */
export function InlineEdit({ name, savedMessage, children }: {
  /** O que está sendo editado, para o leitor de tela: "fase Alvenaria". */
  name: string;
  savedMessage: string;
  children: (onSaved: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const toggleId = useId();
  return (
    <div className="mt-3 grid gap-3">
      <Button
        aria-expanded={open}
        aria-label={open ? `Cancelar edição de ${name}` : `Editar ${name}`}
        className="justify-self-start"
        id={toggleId}
        onClick={() => setOpen(!open)}
        type="button"
        variant="secondary"
      >
        {open ? "Cancelar" : "Editar"}
      </Button>
      {open ? children(() => {
        document.getElementById(toggleId)?.focus();
        setOpen(false);
        showNotice({ message: savedMessage });
      }) : null}
    </div>
  );
}
