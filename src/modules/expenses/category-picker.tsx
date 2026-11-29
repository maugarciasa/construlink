"use client";

import { useState } from "react";
import { fieldErrorProps } from "@/modules/shared/field-errors";
import type { ActionState } from "@/modules/shared/result";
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
  state = {},
  categories,
  value,
  onChange,
}: {
  state?: ActionState;
  categories: CategoryOption[];
  value: string;
  onChange: (id: string) => void;
}) {
  return (
    <fieldset aria-invalid={Boolean(state.error && state.fieldErrors?.categoryId) || undefined} className="grid gap-2">
      <legend className="field-label mb-1.5">Categoria</legend>
      {/* The label keeps the 44px touch target; the visible pill is smaller. */}
      {categories.length ? (
        <div className="flex flex-wrap gap-x-1.5 gap-y-0">
          {categories.map((category) => (
            <label className="flex min-h-11 cursor-pointer items-center" key={category.id}>
              <input
                checked={value === category.id}
                className="peer sr-only"
                {...fieldErrorProps(state, "categoryId", "expense-error")} name="categoryId"
                onChange={() => onChange(category.id)}
                required
                type="radio"
                value={category.id}
              />
              <span className="rounded-full border border-[var(--input-border)] bg-[var(--surface)] px-3 py-1.5 text-sm font-semibold max-w-full break-words text-left sm:whitespace-nowrap peer-checked:border-[var(--action)] peer-checked:bg-[var(--action)] peer-checked:text-white peer-focus-visible:outline peer-focus-visible:outline-[3px] peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--focus)]">
                {category.name}
              </span>
            </label>
          ))}
        </div>
      ) : (
        <p className="text-sm text-[var(--muted)]">Nenhuma categoria disponível.</p>
      )}
    </fieldset>
  );
}

/** Dias × diária, para mão de obra. Os campos não são enviados: só preenchem o Valor. */
export function LaborCalculator({ onUse }: { onUse: (amount: string) => void }) {
  const [days, setDays] = useState("");
  const [daily, setDaily] = useState("");
  const [applied, setApplied] = useState(0);
  const total = laborTotalCents(days, daily);

  return (
    <div className="grid gap-3 rounded-xl border border-[var(--input-border)] p-3">
      <p className="text-sm font-semibold">Calcular diárias</p>
      <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-3">
        <div className="grid gap-1.5">
          <FieldLabel htmlFor="labor-days">Dias</FieldLabel>
          <Input id="labor-days" inputMode="numeric" min={1} onChange={(e) => { setApplied(0); setDays(e.target.value); }} type="number" value={days} />
        </div>
        <div className="grid gap-1.5">
          <FieldLabel htmlFor="labor-daily">Diária (R$)</FieldLabel>
          <Input id="labor-daily" inputMode="decimal" onChange={(e) => { setApplied(0); setDaily(e.target.value); }} placeholder="0,00" value={daily} />
        </div>
      </div>
      <div className="grid gap-2 sm:flex sm:items-center sm:justify-between">
        <p className="text-sm text-[var(--muted)] tabular-nums" aria-live="polite">
          {applied ? `Valor preenchido com ${formatBRL(applied)}.` : total ? `Total: ${formatBRL(total)}` : "Informe dias e diária."}
        </p>
        <Button
          className="w-full sm:w-auto"
          disabled={!total}
          onClick={() => {
            if (!total) return;
            setApplied(total);
            onUse(centsToInput(total));
          }}
          type="button"
          variant="secondary"
        >
          Usar total
        </Button>
      </div>
    </div>
  );
}