"use client";

import { useActionState, useMemo, useRef, useState, type ChangeEvent } from "react";
import { Camera } from "lucide-react";
import { Button, Card, CardContent, CardHeader, FieldError, FieldLabel, Input } from "@/components/ui";
import { MAX_REQUEST_PHOTO_BYTES } from "@/modules/shared/receipt-limits";
import { shrinkPhoto } from "@/modules/expenses/shrink-photo";
import type { ActionState } from "@/modules/shared/result";
import { keepFieldsOnSubmit, useSuccessKey } from "@/modules/shared/keep-fields";
import { saveDiaryEntryAction } from "./actions";

const MAX_PHOTOS = 6;

export function DiaryForm({ workId, today }: { workId: string; today: string }) {
  const [state, save, pending] = useActionState<ActionState, FormData>(saveDiaryEntryAction, {});
  // Um id também indica que o registro já foi salvo no diário, mesmo se a foto falhar depois.
  const savedState = useMemo(() => ({ success: state.success ?? state.id }), [state]);
  const successKey = useSuccessKey(savedState);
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
    <Card>
      <CardHeader>
        <h2 className="ui-card-title">Novo registro</h2>
      </CardHeader>
      <CardContent>
        <form
          action={save}
          className="grid gap-3"
          key={successKey}
          onSubmit={keepFieldsOnSubmit(save)}
        >
          <input name="workId" type="hidden" value={workId} />
          <div className="grid gap-1.5">
            <FieldLabel htmlFor="diary-date">Data</FieldLabel>
            <Input defaultValue={today} id="diary-date" max={today} name="entryOn" required type="date" />
          </div>
          <div className="grid gap-1.5">
            <FieldLabel htmlFor="diary-weather">Clima</FieldLabel>
            <select defaultValue="" id="diary-weather" name="weather">
              <option value="">Não informar</option>
              <option value="sol">Sol</option>
              <option value="nublado">Nublado</option>
              <option value="chuva">Chuva</option>
              <option value="outro">Outro</option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <FieldLabel htmlFor="diary-workers">Pessoas na obra</FieldLabel>
              <Input enterKeyHint="next" id="diary-workers" inputMode="numeric" max={500} min={0} name="workers" step={1} type="number" />
            </div>
            <div className="grid gap-1.5">
              <FieldLabel htmlFor="diary-progress">Andamento (%)</FieldLabel>
              <Input enterKeyHint="next" id="diary-progress" inputMode="numeric" max={100} min={0} name="progressPct" step={1} type="number" />
            </div>
          </div>
          <div className="grid gap-1.5">
            <FieldLabel htmlFor="diary-note">O que foi feito</FieldLabel>
            <textarea id="diary-note" maxLength={2000} name="note" required rows={4} />
          </div>
          <div className="grid gap-2">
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
          </div>
          {state.error ? <FieldError id="diary-error">{state.error}</FieldError> : null}
          {state.success ? <p className="text-sm text-[var(--muted)]" role="status">{state.success}</p> : null}
          <Button disabled={pending || preparing || Boolean(photoError)} type="submit" variant="primary">Salvar registro</Button>
        </form>
      </CardContent>
    </Card>
  );
}
