import Form from "next/form";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FileSpreadsheet, FileText } from "lucide-react";
import { SITUATIONS } from "@/modules/reports/build-report";
import { parseReportQuery } from "@/modules/reports/params";
import { loadWorkData } from "@/modules/works/queries";

export const metadata = { title: "Relatórios" };

export default async function ReportsPage({
  params,
  searchParams,
}: {
  params: Promise<{ workId: string }>;
  searchParams: Promise<{ de?: string; ate?: string; categoria?: string; situacao?: string }>;
}) {
  const { workId } = await params;
  const filters = await searchParams;
  const { work, role, data: { data: categories } } = await loadWorkData(workId, (db) =>
    db.from("categories").select("id, name").eq("work_id", workId).order("position"),
  );
  if (role === "launcher") notFound();

  const parsed = parseReportQuery(new URLSearchParams({ format: "xlsx", ...Object.fromEntries(Object.entries(filters).filter(([, v]) => typeof v === "string")) }));
  const query = new URLSearchParams();
  if (parsed.ok) {
    for (const key of ["de", "ate", "categoria", "situacao"] as const) {
      const value = parsed.data[key];
      if (value) query.set(key, value);
    }
  }
  const exportHref = (format: "xlsx" | "pdf") => {
    const withFormat = new URLSearchParams(query);
    withFormat.set("format", format);
    return `/api/obras/${work.id}/export?${withFormat.toString()}`;
  };
  const hasFilters = Object.values(filters).some(Boolean);

  return (
    <div className="grid gap-6">
      <div className="ui-page-header">
        <div>
          <p className="ui-page-eyebrow">{work.name}</p>
          <h1 className="ui-page-title">Relatórios</h1>
        </div>
      </div>

      <Form action={`/obras/${work.id}/relatorios`} className="grid grid-cols-2 gap-3 sm:flex sm:flex-wrap sm:items-end" key={query.toString()}>
        <label className="grid min-w-0 gap-1.5 text-sm font-semibold">
          De (mês)
          <input className="ui-input w-full min-w-0" defaultValue={filters.de ?? ""} name="de" type="month" />
        </label>
        <label className="grid min-w-0 gap-1.5 text-sm font-semibold">
          Até (mês)
          <input className="ui-input w-full min-w-0" defaultValue={filters.ate ?? ""} name="ate" type="month" />
        </label>
        <label className="grid min-w-0 gap-1.5 text-sm font-semibold">
          Categoria
          <select className="w-full min-w-0" defaultValue={filters.categoria ?? ""} name="categoria">
            <option value="">Todas</option>
            {(categories ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <label className="grid min-w-0 gap-1.5 text-sm font-semibold">
          Situação
          <select className="w-full min-w-0" defaultValue={filters.situacao ?? ""} name="situacao">
            <option value="">Todas</option>
            {Object.entries(SITUATIONS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <div className="col-span-2 flex gap-3">
          <button className="ui-button ui-button-secondary flex-1 sm:flex-none" type="submit">Aplicar filtros</button>
          {hasFilters ? (
            <Link className="ui-button ui-button-quiet flex-1 sm:flex-none" href={`/obras/${work.id}/relatorios`}>Limpar</Link>
          ) : null}
        </div>
      </Form>

      {parsed.ok ? (
        <section aria-labelledby="download-title" className="grid gap-3">
          <h2 className="text-base font-semibold" id="download-title">Baixar com os filtros acima</h2>
          <div className="grid gap-3 sm:flex">
            <a className="ui-button ui-button-primary" download href={exportHref("xlsx")}>
              <FileSpreadsheet aria-hidden="true" size={18} />
              <span>Baixar Excel</span>
            </a>
            <a className="ui-button ui-button-secondary" download href={exportHref("pdf")}>
              <FileText aria-hidden="true" size={18} />
              <span>Baixar PDF</span>
            </a>
          </div>
          <p className="text-sm text-[var(--muted)]">Até 5.000 despesas por arquivo. Sem filtro, vale o período todo.</p>
        </section>
      ) : (
        <p className="text-sm text-[var(--danger-text)]" role="alert">{parsed.error}</p>
      )}
    </div>
  );
}
