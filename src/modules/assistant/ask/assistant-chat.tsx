"use client";

import { useState, useTransition, type FormEvent } from "react";
import { Sparkles, Send } from "lucide-react";
import { Button, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui";
import { formatBRL } from "@/lib/format";
import { askAssistantAction } from "./actions";
import type { ToolResult } from "./plan";

interface Turn {
  id: string;
  question: string;
  answer?: string;
  used?: ToolResult | null;
  error?: string;
  pending?: boolean;
}

const EXAMPLES = [
  "Quanto gastei no total este mês?",
  "Quais contas estão vencidas?",
  "Quem foram os fornecedores com maior gasto?",
];

export function AssistantChat({ workId }: { workId: string }) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [question, setQuestion] = useState("");
  const [isPending, startTransition] = useTransition();

  function handleSubmit(event?: FormEvent) {
    if (event) event.preventDefault();
    const trimmed = question.trim();
    if (!trimmed || isPending) return;

    const turnId = crypto.randomUUID();
    const currentQuestion = trimmed;
    setQuestion("");

    setTurns((prev) => [
      ...prev,
      { id: turnId, question: currentQuestion, pending: true },
    ]);

    startTransition(async () => {
      const formData = new FormData();
      formData.set("workId", workId);
      formData.set("question", currentQuestion);

      const res = await askAssistantAction(formData);
      setTurns((prev) =>
        prev.map((t) => {
          if (t.id !== turnId) return t;
          if (res.ok) {
            return {
              ...t,
              pending: false,
              answer: res.answer,
              used: res.used,
            };
          }
          return {
            ...t,
            pending: false,
            error: res.error,
          };
        }),
      );
    });
  }

  function handleExampleClick(example: string) {
    setQuestion(example);
  }

  return (
    <div className="grid gap-6">
      {turns.length > 0 && (
        <div className="grid gap-4" aria-live="polite">
          {turns.map((turn) => (
            <div key={turn.id} className="ui-card p-4 grid gap-3">
              <div className="flex items-start gap-2">
                <span className="font-medium text-sm text-[var(--muted)]">Pergunta:</span>
                <p className="text-sm font-semibold">{turn.question}</p>
              </div>

              {turn.pending && (
                <div className="flex items-center gap-2 text-sm text-[var(--muted)]">
                  <Sparkles size={16} className="animate-spin" />
                  <span>Consultando dados e formulando resposta...</span>
                </div>
              )}

              {turn.error && (
                <p className="text-sm text-[var(--danger-text)]" role="alert">
                  {turn.error}
                </p>
              )}

              {turn.answer && (
                <div className="grid gap-2 border-t border-[var(--line)] pt-3">
                  <p className="text-sm text-[var(--text)] leading-relaxed whitespace-pre-wrap">{turn.answer}</p>

                  {turn.used && (
                    <details className="mt-2 text-xs">
                      <summary className="cursor-pointer text-[var(--muted)] hover:text-[var(--text)] font-medium select-none">
                        Dados usados ({turn.used.title})
                      </summary>
                      <div className="mt-2 overflow-x-auto">
                        <Table caption={turn.used.title} className="text-xs">
                          <TableHead>
                            <TableRow>
                              {turn.used.columns.map((col, idx) => (
                                <TableHeader key={idx}>{col}</TableHeader>
                              ))}
                            </TableRow>
                          </TableHead>
                          <TableBody>
                            {turn.used.rows.map((row, rowIdx) => (
                              <TableRow key={rowIdx}>
                                {row.map((val, colIdx) => (
                                  <TableCell key={colIdx}>
                                    {typeof val === "number" && turn.used?.columns[colIdx]?.endsWith("(R$)") ? formatBRL(Math.round(val * 100)) : String(val)}
                                  </TableCell>
                                ))}
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                        {turn.used.truncated && (
                          <p className="mt-1 text-xs text-[var(--muted)] italic">
                            Mostrando só as primeiras linhas.
                          </p>
                        )}
                      </div>
                    </details>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <div className="grid gap-2">
        <p className="text-xs text-[var(--muted)] font-medium">Sugestões de perguntas:</p>
        <div className="flex flex-wrap gap-2">
          {EXAMPLES.map((ex) => (
            <button
              key={ex}
              type="button"
              className="inline-flex items-center min-h-11 px-3.5 py-2 rounded-full bg-[var(--surface-soft)] text-xs font-medium text-[var(--muted)] hover:text-[var(--text)] hover:border-[var(--action)] border border-[var(--line)] transition-colors cursor-pointer text-left"
              onClick={() => handleExampleClick(ex)}
            >
              {ex}
            </button>
          ))}
        </div>
      </div>

      <form onSubmit={handleSubmit} className="grid gap-3">
        <label htmlFor="assistant-question" className="sr-only">
          Pergunta sobre os gastos da obra
        </label>
        <textarea
          id="assistant-question"
          name="question"
          rows={3}
          maxLength={300}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ex: Quanto gastei com material elétrico até hoje?"
          className="ui-input p-3 text-sm rounded-lg border border-[var(--line)] focus:outline-none focus:ring-2 focus:ring-[var(--focus)] resize-none"
          disabled={isPending}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              handleSubmit();
            }
          }}
        />
        <div className="flex items-center justify-between gap-3">
          <span className="min-w-0 text-xs text-[var(--muted)]">
            {question.length}/300 · Enter envia
          </span>
          <Button
            type="submit"
            variant="primary"
            disabled={isPending || question.trim().length < 3}
            className="flex shrink-0 items-center gap-1.5 whitespace-nowrap"
          >
            <Send size={15} />
            <span>{isPending ? "Perguntando..." : "Perguntar"}</span>
          </Button>
        </div>
      </form>
    </div>
  );
}
