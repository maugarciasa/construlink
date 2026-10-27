"use client";

import { Button } from "@/components/ui";

/** Aviso de despesa igual no mesmo dia: salvar mesmo assim (envia o formulário) ou voltar para revisar. */
export function DuplicateNotice({ description, saving, onReview, onConfirm }: { description: string; saving: boolean; onReview: () => void; onConfirm: () => void }) {
  return (
    <div className="grid gap-3 rounded-xl border border-[var(--line)] p-3" role="alert">
      <p className="text-base">Já existe uma despesa igual neste dia: {description}</p>
      <div className="grid gap-2 sm:flex">
        <Button className="w-full sm:w-auto" disabled={saving} onClick={onConfirm} type="button" variant="primary">Salvar mesmo assim</Button>
        <Button className="w-full sm:w-auto" onClick={onReview} type="button" variant="secondary">Revisar</Button>
      </div>
    </div>
  );
}
