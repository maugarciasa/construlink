"use client";

import { Button } from "@/components/ui";

/** Aviso de despesa igual no mesmo dia ou foto repetida: salvar mesmo assim ou voltar para revisar. */
export function DuplicateNotice({ description, message, saving, onReview, onConfirm }: { description: string; message?: string; saving: boolean; onReview: () => void; onConfirm: () => void }) {
  const heading = message ? `${message.replace(/\.$/, "")}: ${description}` : `Já existe uma despesa igual neste dia: ${description}`;
  return (
    <div className="grid gap-3 rounded-xl border border-[var(--line)] p-3" role="alert">
      <p className="text-base">{heading}</p>
      <div className="grid gap-2 sm:flex">
        <Button className="w-full sm:w-auto" disabled={saving} onClick={onConfirm} type="button" variant="primary">Salvar mesmo assim</Button>
        <Button className="w-full sm:w-auto" onClick={onReview} type="button" variant="secondary">Revisar</Button>
      </div>
    </div>
  );
}
