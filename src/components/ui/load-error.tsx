"use client";

import { useState, type ReactNode } from "react";
import { Button } from "./button";

/**
 * Falha ao carregar uma parte da tela. O app instalado não tem botão de recarregar nem "puxar para atualizar",
 * então a saída precisa estar na própria mensagem.
 */
export function LoadError({ children, role = "alert" }: { children: ReactNode; role?: "alert" | "status" }) {
  const [reloading, setReloading] = useState(false);
  return (
    <div className="load-error">
      <p className="field-error" role={role}>{children}</p>
      <Button
        disabled={reloading}
        onClick={() => {
          setReloading(true);
          window.location.reload();
        }}
        type="button"
        variant="secondary"
      >
        {reloading ? "Carregando…" : "Tentar de novo"}
      </Button>
    </div>
  );
}
