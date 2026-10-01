import { randomUUID } from "node:crypto";
import Link from "next/link";
import { ArrowLeft, Sparkles } from "lucide-react";
import { WorkForm } from "@/modules/works/work-form";

export default function NewWorkPage() {
  return (
    <div className="grid gap-6 max-w-4xl mx-auto w-full">
      <div>
        <Link
          className="inline-flex items-center gap-2 rounded-full border border-[var(--line)] bg-[var(--surface)] px-3.5 py-1.5 text-xs font-semibold text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--surface-soft)] transition-all active:scale-[0.98] shadow-2xs"
          href="/obras"
        >
          <ArrowLeft size={14} />
          Voltar para obras
        </Link>
      </div>

      <div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-soft)] px-3 py-0.5 text-xs font-bold text-[var(--action)] uppercase tracking-wider mb-2">
          <Sparkles size={12} />
          Novo Projeto
        </span>
        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--text)]">
          Cadastrar Nova Obra
        </h1>
        <p className="mt-1.5 text-sm text-[var(--muted)] max-w-2xl leading-relaxed">
          Defina o nome da obra, tipo de construção e medidas do lote. Os ambientes e categorias podem ser personalizados a qualquer momento.
        </p>
      </div>

      <WorkForm submissionKey={randomUUID()} />
    </div>
  );
}
