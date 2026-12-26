"use client";

import { startTransition, useActionState, useRef, useState, type ChangeEvent } from "react";
import { Camera } from "lucide-react";
import { Button, FieldError, FieldLabel, Input } from "@/components/ui";
import { MAX_REQUEST_PHOTO_BYTES } from "@/modules/shared/receipt-limits";
import { shrinkPhoto } from "@/modules/expenses/shrink-photo";
import type { ActionState } from "@/modules/shared/result";
import { keepFieldsOnSubmit, useSuccessKey } from "@/modules/shared/keep-fields";
import { saveDiaryEntryAction, updateDiaryEntryAction } from "./actions";
import type { DiaryEntry } from "./service";

const MAX_PHOTOS = 6;

/** Cria um registro ou, com `entry`, corrige os dados do que já existe (as fotos ficam como estão). */
export function DiaryForm({ workId, today, entry, onSaved }: { workId: string; today: string; entry?: DiaryEntry; onSaved?: () => void }) {
  const [state, save, pending] = useActionState<ActionState, FormData>(async (previous, formData) => {
    if (!entry) {
      const created = await saveDiaryEntryAction(previous, formData);
      // Um erro sem id (ex.: fotos demais) não pode fazer o próximo envio criar outro registro.
      return created.error && previous.error && previous.id ? { id: previous.id, ...created } : created;
    }
    const result = await updateDiaryEntryAction(previous, formData);
    if (result.success) onSaved?.();
    return result;
  }, {});
  const fieldId = (field: string) => `diary-${field}${entry ? `-${entry.id}` : ""}`;
  // O registro entrou, mas uma foto falhou: o próximo envio completa este registro em vez de criar outro.
  const retryId = !entry && state.error ? state.id : undefined;
  const successKey = useSuccessKey(state);
  const [photoLabel, setPhotoLabel] = useState({ successKey: 0, text: "" });
  const [photoError, setPhotoError] = useState("");
  const [preparing, setPreparing] = useState(false);
  const selectionRef = useRef(0);

  async function onPick(event: ChangeEvent<HTMLInputElement>) {
    const generation = ++selectionRef.current;
    const input = event.currentTarget;
    const picked = Array.from(input.files ?? []);
    setPhotoLabel({ successKey, text: picked.length ? `${picked.length} ${picked.length === 1 ? "foto" : "fotos"}` : "" });
    setPhotoError("");
    if (picked.length > MAX_PHOTOS) {
      setPreparing(false);
      setPhotoError(`Escolha no máximo ${MAX_PHOTOS} fotos.`);
      return;
    }
    setPreparing(true);
    const photos = await Promise.all(picked.map(shrinkPhoto));
    if (generation !== selectionRef.current) return;
    if (photos.some((photo, index) => photo !== picked[index])) {
      const transfer = new DataTransfer();
      for (const photo of photos) transfer.items.add(photo);
      input.files = transfer.files;
    }
    setPreparing(false);
    if (photos.reduce((sum, file) => sum + file.size, 0) > MAX_REQUEST_PHOTO_BYTES) setPhotoError("As fotos juntas passam de 15 MiB. Escolha menos fotos.");
  }

  return (
    <form
      action={save}
      className="grid gap-3"
      key={successKey}
      onSubmit={keepFieldsOnSubmit(save)}
    >
      <input name="workId" type="hidden" value={workId} />
      {entry || retryId ? <input name="id" type="hidden" value={entry?.id ?? retryId} /> : null}
      <div className={`grid gap-3 ${retryId ? "opacity-60" : ""}`} inert={Boolean(retryId)}>
      <div className="grid gap-1.5">
        <FieldLabel htmlFor={fieldId("date")}>Data</FieldLabel>
        <Input defaultValue={entry?.entryOn ?? today} id={fieldId("date")} max={today} name="entryOn" required type="date" />
      </div>
      <div className="grid gap-1.5">
        <FieldLabel htmlFor={fieldId("weather")}>Clima</FieldLabel>
        <select defaultValue={entry?.weather ?? ""} id={fieldId("weather")} name="weather">
          <option value="">Não informar</option>
          <option value="sol">Sol</option>
          <option value="nublado">Nublado</option>
          <option value="chuva">Chuva</option>
          <option value="outro">Outro</option>
        </select>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="grid gap-1.5">
          <FieldLabel htmlFor={fieldId("workers")}>Pessoas na obra</FieldLabel>
          <Input defaultValue={entry?.workers ?? ""} enterKeyHint="next" id={fieldId("workers")} inputMode="numeric" max={500} min={0} name="workers" step={1} type="number" />
        </div>
        <div className="grid gap-1.5">
          <FieldLabel htmlFor={fieldId("progress")}>Andamento (%)</FieldLabel>
          <Input defaultValue={entry?.progressPct ?? ""} enterKeyHint="next" id={fieldId("progress")} inputMode="numeric" max={100} min={0} name="progressPct" step={1} type="number" />
        </div>
      </div>
      <div className="grid gap-1.5">
        <FieldLabel htmlFor={fieldId("note")}>O que foi feito</FieldLabel>
        <textarea defaultValue={entry?.note} id={fieldId("note")} maxLength={2000} name="note" required rows={4} />
      </div>
      </div>
      {entry ? null : <div className="grid gap-2">
        <FieldLabel htmlFor="diary-photo">Fotos (opcional)</FieldLabel>
        <p className="text-sm text-[var(--muted)]">Até {MAX_PHOTOS} fotos.</p>
        <input
          accept="image/jpeg,image/png,image/webp"
          className="peer sr-only"
          id="diary-photo"
          multiple
          name="photo"
          onChange={(event) => { void onPick(event); }}
          type="file"
        />
        <label className="ui-button ui-button-secondary w-full min-w-0 cursor-pointer peer-focus-visible:outline peer-focus-visible:outline-[3px] peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--focus)]" htmlFor="diary-photo">
          <Camera aria-hidden="true" size={18} />
          <span className="min-w-0 truncate">{(photoLabel.successKey === successKey && photoLabel.text) || "Fotografar ou escolher fotos"}</span>
        </label>
        {photoError ? <FieldError id="diary-photo-error">{photoError}</FieldError> : null}
      </div>}
      {state.error ? <FieldError id={fieldId("error")}>{state.error}</FieldError> : null}
      {state.success ? <p className="text-sm text-[var(--muted)]" role="status">{state.success}</p> : null}
      <Button disabled={pending || preparing || Boolean(photoError)} type="submit" variant="primary">{retryId ? "Enviar fotos de novo" : "Salvar registro"}</Button>
      {retryId ? (
        <Button
          disabled={pending}
          onClick={(event) => {
            const formData = new FormData(event.currentTarget.form!);
            formData.delete("photo");
            startTransition(() => save(formData));
          }}
          type="button"
          variant="secondary"
        >
          Seguir sem as fotos que faltam
        </Button>
      ) : null}
    </form>
  );
}
