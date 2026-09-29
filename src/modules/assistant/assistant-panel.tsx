"use client";

import Link from "next/link";
import { useState, useTransition, type FormEvent } from "react";
import { requestAssistantDraftAction } from "./actions";
import type { AssistantDraft } from "./schemas";

type Suggestion = AssistantDraft["suggestions"][number];

function copyDraft(draft: AssistantDraft): string {
  return [
    draft.summary,
    ...draft.assumptions.map((assumption) => `Premissa: ${assumption}`),
    ...draft.suggestions.map((suggestion) =>
      `${suggestion.name} | ${suggestion.category} | ${suggestion.stage} | ${suggestion.unit}\n${suggestion.rationale}`),
  ].join("\n\n");
}

export function AssistantPanel({ workId }: { workId: string }) {
  const [draft, setDraft] = useState<AssistantDraft | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [pending, startTransition] = useTransition();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    const formData = new FormData(event.currentTarget);
    startTransition(async () => {
      await requestAssistantDraftAction(formData).then((result) => {
        if (!result.ok) {
          setError(result.error);
          return;
        }
        setDraft(result.draft);
        setNotice("Rascunho criado. Revise todos os itens antes de lançar no orçamento.");
      }).catch(() => setError("Não foi possível gerar o rascunho. Tente novamente."));
    });
  }

  function editSuggestion(index: number, field: keyof Suggestion, value: string) {
    setDraft((current) => current ? {
      ...current,
      suggestions: current.suggestions.map((suggestion, suggestionIndex) =>
        suggestionIndex === index ? { ...suggestion, [field]: value } : suggestion),
    } : current);
  }

  async function copy() {
    if (!draft) return;
    try {
      await navigator.clipboard.writeText(copyDraft(draft));
      setNotice("Rascunho copiado. Valores e quantidades devem ser preenchidos por você.");
    } catch {
      setError("O navegador não permitiu copiar. Selecione e copie os itens manualmente.");
    }
  }

  return (
    <section aria-labelledby="assistant-title" className="grid gap-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-950">
      <div className="grid gap-2">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">Sugestão opcional</p>
        <h2 className="text-xl font-semibold" id="assistant-title">Rascunho assistido por IA</h2>
        <p className="max-w-3xl text-sm leading-6 text-slate-600 dark:text-slate-300">
          Enviamos somente a descrição digitada nesta ação à OpenAI. O Construlink não salva o texto enviado nem o rascunho.
          A OpenAI pode reter conteúdo em logs de abuso por até 30 dias; <code>store=false</code> não remove essa retenção.
          Não envie CPF, dados bancários, contatos, anexos, valores ou medidas sem conferi-los.
        </p>
      </div>

      <form className="grid gap-4" onSubmit={submit}>
        <input name="workId" type="hidden" value={workId} />
        <label className="grid gap-2 text-sm font-medium" htmlFor="assistant-description">
          O que deseja organizar?
          <textarea
            autoComplete="off"
            className="min-h-28 rounded-xl border border-slate-300 bg-transparent px-3 py-2 font-normal outline-none focus-visible:ring-2 focus-visible:ring-slate-500 dark:border-slate-700"
            id="assistant-description"
            maxLength={1200}
            minLength={20}
            name="description"
            placeholder="Ex.: itens gerais para planejar a etapa de vedação."
            required
          />
        </label>
        <label className="flex items-start gap-3 text-sm leading-6">
          <input className="mt-1 size-4 accent-slate-900" name="consent" required type="checkbox" />
          <span>Concordo em enviar esta descrição curta à OpenAI para esta geração, ciente da retenção informada acima.</span>
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <button className="rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50 dark:bg-white dark:text-slate-950" disabled={pending} type="submit">
            {pending ? "Preparando rascunho…" : "Gerar rascunho"}
          </button>
          <span className="text-xs text-slate-500">Sem quantidades, preços, IDs ou lançamento automático.</span>
        </div>
      </form>

      {error ? <p className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800 dark:bg-rose-950 dark:text-rose-200" role="alert">{error}</p> : null}
      {notice ? <p className="text-sm text-emerald-700 dark:text-emerald-300" role="status">{notice}</p> : null}

      {draft ? (
        <div className="grid gap-4 border-t border-slate-200 pt-5 dark:border-slate-800">
          <div>
            <h3 className="font-semibold">Revise e edite antes de usar</h3>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">A sugestão não altera orçamento, categorias nem etapas. Confirme projeto, unidade e preço com suas fontes.</p>
          </div>
          <p className="rounded-xl bg-slate-50 p-3 text-sm leading-6 dark:bg-slate-900">{draft.summary}</p>
          {draft.assumptions.length ? (
            <ul className="list-disc space-y-1 pl-5 text-sm text-slate-600 dark:text-slate-300">
              {draft.assumptions.map((assumption, index) => <li key={`${index}-${assumption}`}>{assumption}</li>)}
            </ul>
          ) : null}
          <div className="grid gap-3">
            {draft.suggestions.map((suggestion, index) => (
              <fieldset className="grid gap-3 rounded-xl border border-slate-200 p-4 dark:border-slate-800" key={`${index}-${suggestion.name}`}>
                <legend className="px-1 text-sm font-semibold">Item sugerido {index + 1}</legend>
                <label className="grid gap-1 text-sm" htmlFor={`assistant-name-${index}`}>
                  Nome do item
                  <input className="rounded-lg border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700" id={`assistant-name-${index}`} maxLength={120} onChange={(event) => editSuggestion(index, "name", event.currentTarget.value)} value={suggestion.name} />
                </label>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="grid gap-1 text-sm" htmlFor={`assistant-category-${index}`}>
                    Categoria
                    <select className="rounded-lg border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700" id={`assistant-category-${index}`} onChange={(event) => editSuggestion(index, "category", event.currentTarget.value)} value={suggestion.category}>
                      <option value="material">Material</option><option value="labor">Mão de obra</option><option value="service">Serviço</option>
                      <option value="transport">Transporte</option><option value="equipment">Equipamento</option><option value="other">Outro</option>
                    </select>
                  </label>
                  <label className="grid gap-1 text-sm" htmlFor={`assistant-stage-${index}`}>
                    Etapa sugerida
                    <input className="rounded-lg border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700" id={`assistant-stage-${index}`} maxLength={80} onChange={(event) => editSuggestion(index, "stage", event.currentTarget.value)} value={suggestion.stage} />
                  </label>
                </div>
                <label className="grid gap-1 text-sm" htmlFor={`assistant-rationale-${index}`}>
                  Motivo
                  <textarea className="min-h-16 rounded-lg border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700" id={`assistant-rationale-${index}`} maxLength={300} onChange={(event) => editSuggestion(index, "rationale", event.currentTarget.value)} value={suggestion.rationale} />
                </label>
                <p className="text-xs text-slate-500">Unidade sugerida: {suggestion.unit}. Informe quantidade e preço somente após conferência.</p>
              </fieldset>
            ))}
          </div>
          <div className="flex flex-wrap gap-3">
            <button className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold dark:border-slate-700" onClick={() => void copy()} type="button">Copiar rascunho revisado</button>
            <Link className="rounded-xl px-4 py-2 text-sm font-semibold underline underline-offset-4" href={`/obras/${workId}/orcamento`}>Abrir orçamento para lançar manualmente</Link>
            <button className="rounded-xl px-4 py-2 text-sm text-slate-600 underline underline-offset-4 dark:text-slate-300" onClick={() => { setDraft(null); setNotice(""); }} type="button">Descartar rascunho</button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
