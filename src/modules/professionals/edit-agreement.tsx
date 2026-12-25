"use client";

import { InlineEdit } from "@/modules/shared/inline-edit";
import { AgreementForm } from "./agreement-form";

export function EditAgreement({ workId, agreement }: { workId: string; agreement: { id: string; name: string; kind: string; agreed: string } }) {
  return (
    <InlineEdit name={`combinado de ${agreement.name}`} savedMessage="Combinado salvo.">
      {(onSaved) => <AgreementForm agreement={agreement} names={[]} onSaved={onSaved} workId={workId} />}
    </InlineEdit>
  );
}
