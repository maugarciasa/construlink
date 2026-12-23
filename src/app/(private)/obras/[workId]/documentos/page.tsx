import { notFound } from "next/navigation";
import { Disclosure, EmptyState } from "@/components/ui";
import { DocumentForm } from "@/modules/documents/document-form";
import { DocumentList } from "@/modules/documents/document-list";
import { listDocuments } from "@/modules/documents/service";
import { signedWorkFileUrls } from "@/modules/documents/work-files";
import { loadWorkData } from "@/modules/works/queries";

export const metadata = { title: "Documentos" };

export default async function DocumentsPage({ params }: { params: Promise<{ workId: string }> }) {
  const { workId } = await params;
  const { work, role, db, data: result } = await loadWorkData(workId, (db) => listDocuments(db, workId));
  if (role === "launcher") notFound();
  const canEdit = role === "owner" && work.status === "active";
  const documents = result.ok ? result.data : [];
  // só caminhos que a consulta (já filtrada pela RLS) devolveu; o link vale 60 segundos
  const urls = await signedWorkFileUrls(db, documents.map((d) => d.path));

  return (
    <div className="grid gap-6">
      <div>
        <p className="ui-page-eyebrow">{work.name}</p>
        <h1 className="ui-page-title">Documentos</h1>
        <p className="ui-page-description">
          Alvará, ART, projetos e contratos da obra, com aviso de validade. O link para abrir vale por um minuto: recarregue a página se expirar.
        </p>
      </div>
      {canEdit ? (
        <div className="max-w-xl">
          <Disclosure open={result.ok && documents.length === 0} title="Novo documento">
            <DocumentForm workId={work.id} />
          </Disclosure>
        </div>
      ) : null}
      {!result.ok ? (
        <p className="text-sm text-[var(--danger-text)]" role="alert">{result.error}</p>
      ) : documents.length === 0 ? (
        <EmptyState
          description={canEdit ? "Envie o alvará, a ART, os projetos e os contratos para tê-los sempre à mão." : "Ainda não há documentos nesta obra."}
          title="Nenhum documento ainda"
        />
      ) : (
        <DocumentList canDelete={canEdit} documents={documents} urls={urls} workId={work.id} />
      )}
    </div>
  );
}
