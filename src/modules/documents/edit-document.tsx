"use client";

import { InlineEdit } from "@/modules/shared/inline-edit";
import { DocumentForm } from "./document-form";
import type { DocumentRow } from "./service";

export function EditDocument({ workId, document }: { workId: string; document: Pick<DocumentRow, "id" | "docType" | "title" | "expiresOn"> }) {
  return (
    <InlineEdit name={`documento ${document.title}`} savedMessage="Documento salvo.">
      {(onSaved) => <DocumentForm document={document} onSaved={onSaved} workId={workId} />}
    </InlineEdit>
  );
}
