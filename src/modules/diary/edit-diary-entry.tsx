"use client";

import { InlineEdit } from "@/modules/shared/inline-edit";
import { DiaryForm } from "./diary-form";
import type { DiaryEntry } from "./service";

export function EditDiaryEntry({ workId, entry, date, today }: { workId: string; entry: DiaryEntry; date: string; today: string }) {
  return (
    <InlineEdit name={`registro de ${date}`} savedMessage="Registro salvo.">
      {(onSaved) => <DiaryForm entry={entry} onSaved={onSaved} today={today} workId={workId} />}
    </InlineEdit>
  );
}
