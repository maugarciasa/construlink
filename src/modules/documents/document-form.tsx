"use client";

import { useActionState, useState } from "react";
import { FileUp } from "lucide-react";
import { Button, FieldError, FieldLabel, Input } from "@/components/ui";
import { MAX_RECEIPT_BYTES } from "@/modules/shared/receipt-limits";
import { keepFieldsOnSubmit, useSuccessKey } from "@/modules/shared/keep-fields";
import type { ActionState } from "@/modules/shared/result";
import { updateDocumentAction, uploadDocumentAction } from "./actions";
import { DOC_TYPE_LABEL } from "./labels";
import type { DocumentRow } from "./service";

/** Envia um documento ou, com `document`, corrige os dados do que já existe (o arquivo fica como está). */
export function DocumentForm({ workId, document, onSaved }: {
  workId: string;
  document?: Pick<DocumentRow, "id" | "docType" | "title" | "expiresOn">;
  onSaved?: () => void;
}) {
  const [state, upload, pending] = useActionState<ActionState, FormData>(async (previous, formData) => {
    if (!document) return uploadDocumentAction(previous, formData);
    const result = await updateDocumentAction(previous, formData);
    if (result.success) onSaved?.();
    return result;
  }, {});
  const fieldId = (field: string) => `document-${field}${document ? `-${document.id}` : ""}`;
  const formKey = useSuccessKey(state);
  const [picked, setPicked] = useState({ key: formKey, name: "", tooBig: false });
  // o formulário limpa a cada envio bem-sucedido (key); o nome do arquivo escolhido vai junto
  const file = picked.key === formKey ? picked : { name: "", tooBig: false };

  return (
    <form action={upload} className="grid gap-3" key={formKey} onSubmit={keepFieldsOnSubmit(upload)}>
      <input name="workId" type="hidden" value={workId} />
      {document ? <input name="id" type="hidden" value={document.id} /> : null}
      <div className="grid gap-1.5">
        <FieldLabel htmlFor={fieldId("type")}>Tipo</FieldLabel>
        <select defaultValue={document?.docType ?? "alvara"} id={fieldId("type")} name="docType">
          {Object.entries(DOC_TYPE_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </div>
      <div className="grid gap-1.5">
        <FieldLabel htmlFor={fieldId("title")}>Título</FieldLabel>
        <Input enterKeyHint="next" autoComplete="off" defaultValue={document?.title} id={fieldId("title")} maxLength={150} name="title" required />
      </div>
      <div className="grid gap-1.5">
        <FieldLabel htmlFor={fieldId("expires")}>Validade (opcional)</FieldLabel>
        <Input defaultValue={document?.expiresOn ?? ""} id={fieldId("expires")} name="expiresOn" type="date" />
      </div>
      {document ? null : <div className="grid gap-2">
        <FieldLabel htmlFor="document-file">Arquivo</FieldLabel>
        <p className="text-sm text-[var(--muted)]">PDF, JPEG, PNG ou WebP, até 15 MiB.</p>
        <input
          accept="application/pdf,image/jpeg,image/png,image/webp"
          className="peer sr-only"
          id="document-file"
          name="file"
          onChange={(event) => {
            const chosen = event.currentTarget.files?.[0];
            setPicked({ key: formKey, name: chosen?.name ?? "", tooBig: Boolean(chosen && chosen.size > MAX_RECEIPT_BYTES) });
          }}
          required
          type="file"
        />
        <label className="ui-button ui-button-secondary w-full min-w-0 cursor-pointer peer-focus-visible:outline peer-focus-visible:outline-[3px] peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--focus)]" htmlFor="document-file">
          <FileUp aria-hidden="true" size={18} />
          <span className="min-w-0 truncate">{file.name || "Escolher arquivo"}</span>
        </label>
        {file.tooBig ? <FieldError id="document-file-error">O arquivo deve ter até 15 MiB.</FieldError> : null}
      </div>}
      {state.error ? <FieldError id={fieldId("error")}>{state.error}</FieldError> : null}
      {state.success ? <p className="text-sm text-[var(--muted)]" role="status">{state.success}</p> : null}
      <Button disabled={pending || file.tooBig} type="submit" variant="primary">{document ? "Salvar documento" : "Enviar documento"}</Button>
    </form>
  );
}
