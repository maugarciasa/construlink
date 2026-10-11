import { Badge, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui";
import { formatDateBR } from "@/lib/format";
import { DeleteDocument } from "./delete-document";
import { DOC_TYPE_LABEL } from "./schema";
import type { DocumentRow } from "./service";

/** Server Component: `urls` vem de signedWorkFileUrls (60 s), pedido só para os caminhos que a RLS deixou ler. */
export function DocumentList({ workId, documents, urls, canDelete }: {
  workId: string;
  documents: DocumentRow[];
  urls: Record<string, string>;
  canDelete: boolean;
}) {
  return (
    <Table caption="Documentos da obra" className="data-table-stack">
      <TableHead>
        <TableRow>
          <TableHeader>Título</TableHeader>
          <TableHeader>Tipo</TableHeader>
          <TableHeader>Validade</TableHeader>
          <TableHeader>Arquivo</TableHeader>
          {canDelete ? <TableHeader>Ações</TableHeader> : null}
        </TableRow>
      </TableHead>
      <TableBody>
        {documents.map((doc) => (
          <TableRow key={doc.id}>
            <TableCell className="break-words">{doc.title}</TableCell>
            <TableCell label="Tipo">{DOC_TYPE_LABEL[doc.docType]}</TableCell>
            <TableCell label="Validade">
              {doc.expiresOn ? (
                <span className="flex flex-wrap items-center gap-1.5">
                  <span className="whitespace-nowrap">{formatDateBR(doc.expiresOn)}</span>
                  {doc.status === "expired" ? <Badge variant="danger">Vencido</Badge> : null}
                  {doc.status === "soon" ? <Badge variant="warning">Vence em breve</Badge> : null}
                </span>
              ) : (
                <span className="text-[var(--muted)]">Sem validade</span>
              )}
            </TableCell>
            <TableCell label="Arquivo">
              {urls[doc.path] ? (
                <a aria-label={`Abrir ${doc.title}`} className="underline" href={urls[doc.path]} rel="noreferrer" target="_blank">Abrir</a>
              ) : (
                <span className="text-[var(--muted)]">Indisponível</span>
              )}
            </TableCell>
            {canDelete ? (
              <TableCell data-actions label="Ações">
                <DeleteDocument id={doc.id} title={doc.title} workId={workId} />
              </TableCell>
            ) : null}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
