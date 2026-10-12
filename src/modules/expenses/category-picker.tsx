"use client";

import { useState } from "react";
import { Button, FieldLabel, Input } from "@/components/ui";
import { centsToInput, formatBRL } from "@/lib/format";
import { laborTotalCents } from "./form-helpers";

export interface CategoryOption {
  id: string;
  name: string;
  kind: string;
}

/** Categorias como chips (radio nativo), para tocar em vez de abrir um select. */
export function CategoryPicker({
  categories,
  value,
  onChange,
}: {
  categories: CategoryOption[];
  value: string;
  onChange: (id: string) => void;
}) {
  return (
    <fieldset className="grid gap-2">
      <legend className="field-label mb-1.5">Categoria</legend>
      <div className="flex flex-wrap gap-1.5">
        {categories.map((category) => (
          <label
            className="flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-[var(--line)] bg-[var(--surface)] px-3 text-[0.9375rem] font-semibold has-checked:border-[var(--action)] has-checked:bg-[var(--action)] has-checked:text-white has-focus-visible:outline has-focus-visible:outline-[3px] has-focus-visible:outline-offset-2 has-focus-visible:outline-[var(--focus)]"
            key={category.id}
          >
            <input
              checked={value === category.id}
              className="sr-only"
              name="categoryId"
              onChange={() => onChange(category.id)}
              required
              type="radio"
              value={category.id}
            />
            {category.name}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Dias × diária, para mão de obra. Os campos não são enviados: só preenchem o Valor. */
export function LaborCalculator({ onUse }: { onUse: (amount: string) => void }) {
  const [days, setDays] = useState("");
  const [daily, setDaily] = useState("");
  const total = laborTotalCents(days, daily);

  return (
    <div className="grid gap-3 rounded-xl border border-[var(--line)] p-3">
      <p className="text-sm font-semibold">Calcular diárias</p>
      <div className="grid grid-cols-2 gap-3">
        <div className="grid gap-1.5">
          <FieldLabel htmlFor="labor-days">Dias</FieldLabel>
          <Input id="labor-days" inputMode="numeric" min={1} onChange={(e) => setDays(e.target.value)} type="number" value={days} />
        </div>
        <div className="grid gap-1.5">
          <FieldLabel htmlFor="labor-daily">Diária (R$)</FieldLabel>
          <Input id="labor-daily" inputMode="decimal" onChange={(e) => setDaily(e.target.value)} placeholder="0,00" value={daily} />
        </div>
      </div>
      <div className="grid gap-2 sm:flex sm:items-center sm:justify-between">
        <p className="text-sm text-[var(--muted)]" aria-live="polite">{total ? `Total: ${formatBRL(total)}` : "Informe dias e diária."}</p>
        <Button className="w-full sm:w-auto" disabled={!total} onClick={() => total && onUse(centsToInput(total))} type="button" variant="secondary">
          Usar total
        </Button>
      </div>
    </div>
  );
}
