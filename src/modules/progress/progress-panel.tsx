"use client";

import { useActionState, useState } from "react";
import { AlertTriangle, CalendarDays, Camera, Check, Clock3, ExternalLink, LoaderCircle, Plus, RefreshCw } from "lucide-react";
import { getDocumentUrlAction } from "@/modules/documents/actions";
import {
  createConstructionJournalEntryAction,
  recordStageProgressAction,
  resolveConstructionOccurrenceAction,
  uploadConstructionPhotoAction,
  updateStageScheduleAction,
  type ProgressActionState,
} from "./actions";
import type { ConstructionJournalEntry, ConstructionPhotoEntry, StageProgressOverview, StageProgressTimelineEntry } from "./types";

const initialState: ProgressActionState = {};
const inputClass = "min-h-11 w-full rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)]";
const labelClass = "grid gap-2 text-sm font-medium";

function ActionFeedback({ state }: { state: ProgressActionState }) {
  return (
    <div aria-live="polite" className="min-h-5 text-sm">
      {state.error ? <p className="text-[var(--danger)]" role="alert">{state.error}</p> : null}
      {state.success ? <p className="font-medium text-[var(--success)]" role="status">{state.success}</p> : null}
    </div>
  );
}

function SubmitButton({ children, pending }: { children: React.ReactNode; pending: boolean }) {
  return (
    <button className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[var(--action)] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[var(--action-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)] disabled:cursor-wait disabled:opacity-60" disabled={pending} type="submit">
      {pending ? <LoaderCircle aria-hidden="true" className="animate-spin" size={17} /> : null}
      {pending ? "Salvando…" : children}
    </button>
  );
}

function StageStatus({ status }: { status: StageProgressOverview["derived_status"] }) {
  const label = {
    not_started: "Não iniciada",
    in_progress: "Em andamento",
    completed: "Concluída",
    delayed: "Atrasada",
    paused: "Pausada",
  }[status];
  const Icon = status === "completed" ? Check : status === "delayed" ? AlertTriangle : status === "not_started" ? Clock3 : RefreshCw;
  return <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--surface-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--muted)]"><Icon aria-hidden="true" size={13} />{label}</span>;
}

function ProgressForm({ workId, stage }: { workId: string; stage: StageProgressOverview }) {
  const [state, action, pending] = useActionState(recordStageProgressAction, initialState);
  return (
    <form action={action} className="grid gap-3 rounded-xl bg-[var(--surface-soft)] p-4 sm:grid-cols-[minmax(8rem,0.45fr)_minmax(12rem,1fr)_auto] sm:items-end">
      <input name="workId" type="hidden" value={workId} />
      <input name="stageId" type="hidden" value={stage.stage_id} />
      <input name="expectedRevision" type="hidden" value={stage.progress_revision} />
      <label className={labelClass}>
        Progresso (%)
        <input className={inputClass} defaultValue={stage.percentage} inputMode="decimal" max="100" min="0" name="percentage" required step="0.01" type="number" />
      </label>
      <label className={labelClass}>
        Nota desta atualização
        <input className={inputClass} maxLength={1000} name="note" placeholder="Opcional" />
      </label>
      <SubmitButton pending={pending}>Registrar progresso</SubmitButton>
      <div className="sm:col-span-3"><ActionFeedback state={state} /></div>
    </form>
  );
}

function ScheduleForm({ workId, stage }: { workId: string; stage: StageProgressOverview }) {
  const [state, action, pending] = useActionState(updateStageScheduleAction, initialState);
  return (
    <details className="group rounded-xl border border-[var(--line)] bg-[var(--surface)]">
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 px-4 text-sm font-semibold marker:hidden focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)]">
        <CalendarDays aria-hidden="true" className="text-[var(--accent)]" size={17} />Datas do cronograma
      </summary>
      <form action={action} className="grid gap-3 border-t border-[var(--line)] p-4 sm:grid-cols-2">
        <input name="workId" type="hidden" value={workId} />
        <input name="stageId" type="hidden" value={stage.stage_id} />
        <input name="expectedVersion" type="hidden" value={stage.stage_version} />
        <label className={labelClass}>Início previsto<input className={inputClass} defaultValue={stage.planned_start_on ?? ""} name="plannedStartOn" type="date" /></label>
        <label className={labelClass}>Fim previsto<input className={inputClass} defaultValue={stage.planned_end_on ?? ""} name="plannedEndOn" type="date" /></label>
        <label className={labelClass}>Início real<input className={inputClass} defaultValue={stage.actual_start_on ?? ""} name="actualStartOn" type="date" /></label>
        <label className={labelClass}>Fim real<input className={inputClass} defaultValue={stage.actual_end_on ?? ""} name="actualEndOn" type="date" /></label>
        <p className="text-xs text-[var(--muted)] sm:col-span-2">Datas reais só mudam quando você as informa aqui.</p>
        <SubmitButton pending={pending}>Salvar datas</SubmitButton>
        <div className="sm:col-span-2"><ActionFeedback state={state} /></div>
      </form>
    </details>
  );
}

function StageCard({ workId, stage, history }: { workId: string; stage: StageProgressOverview; history: StageProgressTimelineEntry[] }) {
  const stageHistory = history.filter((entry) => entry.stage_id === stage.stage_id);
  return (
    <article aria-labelledby={`stage-${stage.stage_id}`} className="grid gap-4 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 shadow-sm sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-semibold" id={`stage-${stage.stage_id}`}>{stage.stage_name}</h3>
          <p className="mt-1 text-sm text-[var(--muted)]">Revisão {stage.progress_revision} · {stage.progress_on ? new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${stage.progress_on}T00:00:00Z`)) : "sem atualização"}</p>
        </div>
        <StageStatus status={stage.derived_status} />
      </div>
      <div aria-label={`${stage.percentage}% concluído`} className="h-2 overflow-hidden rounded-full bg-[var(--surface-soft)]" role="img">
        <div
          className="h-full w-full rounded-full bg-[var(--accent)] origin-left transition-transform duration-300 ease-out"
          style={{ transform: `scaleX(${Math.min(100, Math.max(0, stage.percentage)) / 100})` }}
        />
      </div>
      <p className="text-sm"><span className="font-semibold tabular-nums">{stage.percentage}%</span> informado pelo proprietário{stage.progress_note ? ` · ${stage.progress_note}` : ""}</p>
      <ProgressForm key={`progress-${stage.stage_id}-${stage.progress_revision}`} stage={stage} workId={workId} />
      {stageHistory.length ? (
        <details className="rounded-xl border border-[var(--line)]">
          <summary className="min-h-11 cursor-pointer px-4 py-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)]">Histórico do progresso ({stageHistory.length})</summary>
          <ol className="grid gap-2 border-t border-[var(--line)] p-4">
            {stageHistory.map((entry) => (
              <li className="flex flex-wrap items-center justify-between gap-2 text-sm" key={entry.revision}>
                <span className="font-semibold tabular-nums">{entry.percentage}%</span>
                <time className="text-xs text-[var(--muted)]" dateTime={entry.progress_on}>{new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${entry.progress_on}T00:00:00Z`))}</time>
                {entry.note ? <span className="w-full text-xs text-[var(--muted)]">{entry.note}</span> : null}
              </li>
            ))}
          </ol>
        </details>
      ) : null}
      <ScheduleForm key={`schedule-${stage.stage_id}-${stage.stage_version}`} stage={stage} workId={workId} />
    </article>
  );
}

function JournalForm({ workId, stages }: { workId: string; stages: StageProgressOverview[] }) {
  const [state, action, pending] = useActionState(createConstructionJournalEntryAction, initialState);
  const [entryType, setEntryType] = useState("diary");
  return (
    <section aria-labelledby="journal-form-title" className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5 shadow-sm sm:p-6">
      <div className="mb-4 flex items-center gap-3">
        <span className="rounded-xl bg-[var(--accent-soft)] p-2.5 text-[var(--accent)]"><Plus aria-hidden="true" size={18} /></span>
        <div><h2 className="font-semibold" id="journal-form-title">Novo registro</h2><p className="mt-1 text-sm text-[var(--muted)]">Anote o que aconteceu na obra.</p></div>
      </div>
      <form action={action} className="grid gap-4 sm:grid-cols-2">
        <input name="workId" type="hidden" value={workId} />
        <label className={labelClass}>Tipo<select className={inputClass} name="entryType" onChange={(event) => setEntryType(event.currentTarget.value)} value={entryType}><option value="diary">Diário</option><option value="occurrence">Ocorrência</option></select></label>
        <label className={labelClass}>Etapa<select className={inputClass} defaultValue="" name="stageId"><option value="">Sem etapa específica</option>{stages.map((stage) => <option key={stage.stage_id} value={stage.stage_id}>{stage.stage_name}</option>)}</select></label>
        <label className={labelClass}>Data<input className={inputClass} name="occurredOn" type="date" /></label>
        {entryType === "occurrence" ? (
          <label className={labelClass}>Prioridade<select className={inputClass} name="priority" defaultValue="normal"><option value="low">Baixa</option><option value="normal">Normal</option><option value="high">Alta</option><option value="urgent">Urgente</option></select></label>
        ) : <input name="priority" type="hidden" value="normal" />}
        <label className={`${labelClass} sm:col-span-2`}>Título<input className={inputClass} maxLength={160} name="title" required /></label>
        <label className={`${labelClass} sm:col-span-2`}>Descrição<textarea className={`${inputClass} min-h-24 resize-y`} maxLength={4000} name="body" required rows={4} /></label>
        <label className={labelClass}>Clima informado<input className={inputClass} maxLength={120} name="weather" placeholder="Opcional" /></label>
        <label className={labelClass}>Condição do local<input className={inputClass} maxLength={2000} name="fieldConditions" placeholder="Opcional" /></label>
        <SubmitButton pending={pending}>Salvar registro</SubmitButton>
        <div className="sm:col-span-2"><ActionFeedback state={state} /></div>
      </form>
    </section>
  );
}

function ResolveForm({ workId, entryId }: { workId: string; entryId: string }) {
  const [state, action, pending] = useActionState(resolveConstructionOccurrenceAction, initialState);
  return (
    <form action={action} className="mt-3 grid gap-2 sm:grid-cols-[1fr_auto]">
      <input name="workId" type="hidden" value={workId} />
      <input name="entryId" type="hidden" value={entryId} />
      <label className="sr-only" htmlFor={`resolve-${entryId}`}>Como a ocorrência foi resolvida</label>
      <input className={inputClass} id={`resolve-${entryId}`} maxLength={2000} name="note" placeholder="Descreva a resolução" required />
      <SubmitButton pending={pending}>Resolver</SubmitButton>
      <div className="sm:col-span-2"><ActionFeedback state={state} /></div>
    </form>
  );
}

function JournalTimeline({ workId, entries }: { workId: string; entries: ConstructionJournalEntry[] }) {
  return (
    <section aria-labelledby="journal-title" className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5 shadow-sm sm:p-6">
      <div className="mb-4 flex items-center justify-between gap-3"><div><h2 className="font-semibold" id="journal-title">Diário e ocorrências</h2><p className="mt-1 text-sm text-[var(--muted)]">Histórico por data, etapa e prioridade.</p></div><span className="rounded-full bg-[var(--surface-soft)] px-3 py-1 text-sm tabular-nums">{entries.length}</span></div>
      {entries.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[var(--line)] px-4 py-8 text-center"><CalendarDays aria-hidden="true" className="mx-auto text-[var(--muted)]" size={24} /><p className="mt-2 font-medium">Nenhum registro ainda.</p><p className="mt-1 text-sm text-[var(--muted)]">Anotações e ocorrências aparecerão aqui.</p></div>
      ) : (
        <ol className="grid gap-3">
          {entries.map((entry) => (
            <li className="rounded-xl border border-[var(--line)] p-4" key={entry.entry_id}>
              <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--muted)]"><time dateTime={entry.occurred_on}>{new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${entry.occurred_on}T00:00:00Z`))}</time><span aria-hidden="true">·</span><span>{entry.entry_type === "occurrence" ? `Ocorrência · ${entry.priority}` : "Diário"}</span></div>
              <h3 className="mt-2 font-semibold">{entry.title}</h3>
              <p className="mt-1 whitespace-pre-wrap text-sm text-[var(--muted)]">{entry.body}</p>
              {entry.weather || entry.field_conditions ? <p className="mt-2 text-xs text-[var(--muted)]">{[entry.weather, entry.field_conditions].filter(Boolean).join(" · ")}</p> : null}
              {entry.entry_type === "occurrence" && entry.resolved_on ? <p className="mt-3 flex items-center gap-2 text-sm text-[var(--success)]"><Check aria-hidden="true" size={16} />Resolvida em {new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${entry.resolved_on}T00:00:00Z`))}: {entry.resolution_note}</p> : null}
              {entry.entry_type === "occurrence" && !entry.resolved_on ? <ResolveForm entryId={entry.entry_id} workId={workId} /> : null}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function PhotoUpload({ workId, stages, journal }: { workId: string; stages: StageProgressOverview[]; journal: ConstructionJournalEntry[] }) {
  const [state, action, pending] = useActionState(uploadConstructionPhotoAction, initialState);
  const [fileName, setFileName] = useState("");
  return (
    <section aria-labelledby="photos-title" className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5 shadow-sm sm:p-6">
      <div className="mb-4 flex items-center gap-3"><span className="rounded-xl bg-[var(--accent-soft)] p-2.5 text-[var(--accent)]"><Camera aria-hidden="true" size={18} /></span><div><h2 className="font-semibold" id="photos-title">Fotos da obra</h2><p className="mt-1 text-sm text-[var(--muted)]">Arquivos privados, ligados a uma etapa ou registro.</p></div></div>
      <form action={action} className="grid gap-4 sm:grid-cols-2">
        <input name="workId" type="hidden" value={workId} />
        <label className={labelClass}>Foto<input accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" className={inputClass} name="file" onChange={(event) => setFileName(event.currentTarget.files?.[0]?.name ?? "")} required type="file" /></label>
        <label className={labelClass}>Etapa<select className={inputClass} defaultValue="" name="stageId"><option value="">Sem etapa específica</option>{stages.map((stage) => <option key={stage.stage_id} value={stage.stage_id}>{stage.stage_name}</option>)}</select></label>
        <label className={labelClass}>Registro relacionado<select className={inputClass} defaultValue="" name="journalEntryId"><option value="">Nenhum</option>{journal.map((entry) => <option key={entry.entry_id} value={entry.entry_id}>{entry.title}</option>)}</select></label>
        <label className={`${labelClass} sm:col-span-2`}>Descrição<input className={inputClass} maxLength={1000} name="description" placeholder="Opcional" /></label>
        {fileName ? <p className="text-xs text-[var(--muted)] sm:col-span-2">Selecionado: {fileName}</p> : null}
        <SubmitButton pending={pending}>Enviar foto privada</SubmitButton>
        <div className="sm:col-span-2"><ActionFeedback state={state} /></div>
      </form>
    </section>
  );
}

function OpenPrivatePhoto({ workId, photo }: { workId: string; photo: ConstructionPhotoEntry }) {
  const [error, setError] = useState("");
  async function openPhoto() {
    setError("");
    const popup = window.open("about:blank", "_blank");
    if (popup) popup.opener = null;
    const result = await getDocumentUrlAction(workId, photo.document_id);
    if (!result.ok) {
      popup?.close();
      setError(result.error);
      return;
    }
    if (popup) popup.location.replace(result.url);
    else window.location.assign(result.url);
  }
  return <div className="mt-3"><button className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-[var(--line)] px-3 py-2 text-sm font-semibold hover:bg-[var(--surface-soft)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)]" onClick={() => void openPhoto()} type="button"><ExternalLink aria-hidden="true" size={15} />Abrir foto privada</button>{error ? <p className="mt-2 text-sm text-[var(--danger)]" role="alert">{error}</p> : null}</div>;
}

export function ProgressPanel({
  workId,
  stages,
  journal,
  photos,
  history,
}: {
  workId: string;
  stages: StageProgressOverview[];
  journal: ConstructionJournalEntry[];
  photos: ConstructionPhotoEntry[];
  history: StageProgressTimelineEntry[];
}) {
  return (
    <div className="grid gap-6">
      <section aria-labelledby="stages-title" className="grid gap-4">
        <div><h2 className="text-lg font-semibold" id="stages-title">Etapas e progresso</h2><p className="mt-1 text-sm text-[var(--muted)]">Percentuais informados por você. O sistema não estima progresso com base em gastos.</p></div>
        {stages.length ? <div className="grid gap-4">{stages.map((stage) => <StageCard key={stage.stage_id} history={history} stage={stage} workId={workId} />)}</div> : <div className="rounded-2xl border border-dashed border-[var(--line)] px-5 py-10 text-center"><CalendarDays aria-hidden="true" className="mx-auto text-[var(--muted)]" size={26} /><p className="mt-2 font-semibold">Nenhuma etapa ativa</p><p className="mt-1 text-sm text-[var(--muted)]">Cadastre etapas em Configurações para acompanhar a execução.</p></div>}
      </section>
      <div className="grid items-start gap-6 xl:grid-cols-2">
        <JournalForm stages={stages} workId={workId} />
        <JournalTimeline entries={journal} workId={workId} />
      </div>
      <PhotoUpload journal={journal} stages={stages} workId={workId} />
      <section aria-labelledby="photo-history-title" className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5 shadow-sm sm:p-6">
        <div className="mb-4 flex items-center justify-between gap-3"><div><h2 className="font-semibold" id="photo-history-title">Fotos vinculadas</h2><p className="mt-1 text-sm text-[var(--muted)]">Metadados registrados; acesso ao arquivo continua privado.</p></div><span className="rounded-full bg-[var(--surface-soft)] px-3 py-1 text-sm tabular-nums">{photos.length}</span></div>
        {photos.length === 0 ? <p className="rounded-xl border border-dashed border-[var(--line)] px-4 py-7 text-center text-sm text-[var(--muted)]">Nenhuma foto vinculada ainda.</p> : <ul className="grid gap-3 sm:grid-cols-2">{photos.map((photo) => <li className="rounded-xl border border-[var(--line)] p-4" key={photo.photo_id}><p className="font-medium">{photo.description || "Foto da obra"}</p><p className="mt-1 text-xs text-[var(--muted)]">{photo.captured_at ? `Capturada ${new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium", timeStyle: "short" }).format(new Date(photo.captured_at))}` : `Registrada ${new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium" }).format(new Date(photo.created_at))}`}</p><OpenPrivatePhoto photo={photo} workId={workId} /></li>)}</ul>}
      </section>
    </div>
  );
}
