"use client";

import { useActionState, useState } from "react";
import { FileUp } from "lucide-react";
import { Button, Card, CardContent, CardHeader, FieldError, FieldLabel, Input } from "@/components/ui";
import { MAX_RECEIPT_BYTES } from "@/modules/shared/receipt-limits";
import { keepFieldsOnSubmit, useSuccessKey } from "@/modules/shared/keep-fields";
import type { ActionState } from "@/modules/shared/result";
import { uploadDocumentAction } from "./actions";
import { DOC_TYPE_LABEL } from "./schema";

export function DocumentForm({ workId }: { workId: string }) {
  const [state, upload, pending] = useActionState<ActionState, FormData>(uploadDocumentAction, {});
  const formKey = useSuccessKey(state);
  const [picked, setPicked] = useState({ key: formKey, name: "", tooBig: false });
  // o formulário limpa a cada envio bem-sucedido (key); o nome do arquivo escolhido vai junto
  const file = picked.key === formKey ? picked : { name: "", tooBig: false };

  return (
    <Card>
      <CardHeader>
        <h2 className="ui-card-title">Novo documento</h2>
      </CardHeader>
      <CardContent>
        <form action={upload} className="grid gap-3" key={formKey} onSubmit={keepFieldsOnSubmit(upload)}>
          <input name="workId" type="hidden" value={workId} />
          <div className="grid gap-1.5">
            <FieldLabel htmlFor="document-type">Tipo</FieldLabel>
            <select defaultValue="alvara" id="document-type" name="docType">
              {Object.entries(DOC_TYPE_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </div>
          <div className="grid gap-1.5">
            <FieldLabel htmlFor="document-title">Título</FieldLabel>
            <Input enterKeyHint="next" autoComplete="off" id="document-title" maxLength={150} name="title" required />
          </div>
          <div className="grid gap-1.5">
            <FieldLabel htmlFor="document-expires">Validade (opcional)</FieldLabel>
            <Input id="document-expires" name="expiresOn" type="date" />
          </div>
          <div className="grid gap-2">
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
          </div>
          {state.error ? <FieldError id="document-error">{state.error}</FieldError> : null}
          {state.success ? <p className="text-sm text-[var(--muted)]" role="status">{state.success}</p> : null}
          <Button disabled={pending || file.tooBig} type="submit" variant="primary">Enviar documento</Button>
        </form>
      </CardContent>
    </Card>
  );
}
