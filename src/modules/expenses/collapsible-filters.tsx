"use client";

import { useState, type ReactNode } from "react";
import { ChevronDown, SlidersHorizontal } from "lucide-react";

/** No celular os filtros finos ficam recolhidos (os atalhos rápidos já cobrem o comum); a partir de sm aparecem sempre. */
export function CollapsibleFilters({ active, defaultOpen = false, children }: { active: number; defaultOpen?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="grid gap-2">
      <button
        aria-controls="filtros-despesas"
        aria-expanded={open}
        className="ui-button ui-button-secondary filters-toggle justify-between"
        onClick={() => setOpen((value) => !value)}
        type="button"
      >
        <span className="inline-flex items-center gap-2">
          <SlidersHorizontal aria-hidden="true" size={16} />
          {active > 0 ? `Filtros (${active})` : "Filtros"}
        </span>
        <ChevronDown aria-hidden="true" className={open ? "rotate-180" : ""} size={16} />
      </button>
      <div className={open ? "" : "max-sm:hidden"} id="filtros-despesas">{children}</div>
    </div>
  );
}
