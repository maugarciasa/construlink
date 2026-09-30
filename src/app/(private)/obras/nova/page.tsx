import { randomUUID } from "node:crypto";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { WorkForm } from "@/modules/works/work-form";

export default function NewWorkPage() {
  return (
    <div className="grid gap-6 max-w-4xl mx-auto w-full">
      <div className="flex items-center gap-2">
        <Link
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--muted)] hover:text-[var(--accent)] transition"
          href="/obras"
        >
          <ArrowLeft size={14} />
          Voltar para obras
        </Link>
      </div>

      <div className="ui-page-header">
        <div>
          <p className="ui-page-eyebrow">Novo Projeto</p>
          <h1 className="ui-page-title">Cadastrar Obra</h1>
          <p className="ui-page-description">
            Defina o nome da obra, tipo de construção e medidas do lote. Você poderá personalizar ambientes e categorias a qualquer momento.
          </p>
        </div>
      </div>

      <WorkForm submissionKey={randomUUID()} />
    </div>
  );
}
