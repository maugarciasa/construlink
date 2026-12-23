"use client";

import { useState, type ChangeEvent } from "react";
import { FileSpreadsheet, FileText } from "lucide-react";
import { reportExport } from "./params";

const EMPTY = { de: "", ate: "", categoria: "", situacao: "" };

/** Filtros e links de download: o link sai sempre do que está na tela, sem passo de aplicar. */
export function ReportDownloads({ workId, categories, situations }: {
  workId: string;
  categories: { id: string; name: string }[];
  situations: Record<string, string>;
}) {
  const [filters, setFilters] = useState(EMPTY);
  const report = reportExport(workId, filters);
  const field = (name: keyof typeof EMPTY) => ({
    className: "ui-input w-full min-w-0",
    name,
    onChange: (event: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
      const { value } = event.currentTarget;
      setFilters((current) => ({ ...current, [name]: value }));
    },
    value: filters[name],
  });

  return (
    <>
      <div className="grid grid-cols-2 gap-3 sm:flex sm:flex-wrap sm:items-end">
        <label className="grid min-w-0 gap-1.5 text-sm font-semibold">
          De (mês)
          <input {...field("de")} type="month" />
        </label>
        <label className="grid min-w-0 gap-1.5 text-sm font-semibold">
          Até (mês)
          <input {...field("ate")} type="month" />
        </label>
        <label className="grid min-w-0 gap-1.5 text-sm font-semibold">
          Categoria
          <select {...field("categoria")}>
            <option value="">Todas</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <label className="grid min-w-0 gap-1.5 text-sm font-semibold">
          Situação
          <select {...field("situacao")}>
            <option value="">Todas</option>
            {Object.entries(situations).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        {Object.values(filters).some(Boolean) ? (
          <button className="ui-button ui-button-quiet col-span-2" onClick={() => setFilters(EMPTY)} type="button">Limpar</button>
        ) : null}
      </div>

      {report.ok ? (
        <section aria-labelledby="download-title" className="grid gap-3">
          <h2 className="text-base font-semibold" id="download-title">Baixar com os filtros acima</h2>
          <div className="grid gap-3 sm:flex">
            <a className="ui-button ui-button-primary" download href={report.href("xlsx")}>
              <FileSpreadsheet aria-hidden="true" size={18} />
              <span>Baixar Excel</span>
            </a>
            <a className="ui-button ui-button-secondary" download href={report.href("pdf")}>
              <FileText aria-hidden="true" size={18} />
              <span>Baixar PDF</span>
            </a>
          </div>
          <p className="text-sm text-[var(--muted)]">Até 5.000 despesas por arquivo. Sem filtro, vale o período todo.</p>
        </section>
      ) : (
        <p className="text-sm text-[var(--danger-text)]" role="alert">{report.error}</p>
      )}
    </>
  );
}
