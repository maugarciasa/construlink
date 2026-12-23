import Form from "next/form";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FileText } from "lucide-react";
import { EmptyState, NumericText } from "@/components/ui";
import { MONTH_PATTERN } from "@/lib/dates";
import { formatBRL, formatDateBR } from "@/lib/format";
import { listWorkReceipts } from "@/modules/expenses/receipt-gallery";
import { loadWorkData } from "@/modules/works/queries";

export const metadata = { title: "Notas" };

export default async function ReceiptGalleryPage({
  params,
  searchParams,
}: {
  params: Promise<{ workId: string }>;
  searchParams: Promise<{ q?: string; mes?: string; pagina?: string }>;
}) {
  const { workId } = await params;
  const { q, mes, pagina } = await searchParams;
  const month = mes && MONTH_PATTERN.test(mes) ? mes : "";
  const search = q?.trim().slice(0, 100) ?? "";
  const requested = Number.parseInt(pagina ?? "1", 10);
  const { work, role, data: gallery } = await loadWorkData(workId, (db) =>
    listWorkReceipts(db, workId, { q: search, month, page: Number.isFinite(requested) ? requested : 1 }),
  );
  if (role === "launcher") notFound();
  const base = `/obras/${work.id}/notas`;

  function pageHref(page: number) {
    const query = new URLSearchParams();
    if (search) query.set("q", search);
    if (month) query.set("mes", month);
    if (page > 1) query.set("pagina", String(page));
    const text = query.toString();
    return text ? `${base}?${text}` : base;
  }

  return (
    <div className="grid gap-6">
      <div className="ui-page-header">
        <div>
          <p className="ui-page-eyebrow">{work.name}</p>
          <h1 className="ui-page-title">Notas</h1>
        </div>
      </div>

      <Form action={base} className="grid grid-cols-2 gap-3 sm:flex sm:flex-wrap sm:items-end" key={`${search}|${month}`}>
        <label className="col-span-2 grid min-w-0 gap-1.5 text-sm font-semibold sm:col-span-1">
          Buscar
          <input className="ui-input w-full min-w-0" defaultValue={search} maxLength={100} name="q" placeholder="Fornecedor ou descrição" type="search" />
        </label>
        <label className={`${search || month ? "col-span-2" : ""} grid min-w-0 gap-1.5 text-sm font-semibold sm:col-span-1`}>
          Mês
          <input className="ui-input w-full min-w-0" defaultValue={month} name="mes" type="month" />
        </label>
        <div className={`${search || month ? "col-span-2" : ""} flex items-end gap-3`}>
          <button className="ui-button ui-button-secondary flex-1 sm:flex-none" type="submit">Filtrar</button>
          {search || month ? <Link className="ui-button ui-button-quiet flex-1 sm:flex-none" href={base}>Limpar</Link> : null}
        </div>
      </Form>

      <p className="text-sm text-[var(--muted)]" hidden={gallery.failed}>
        {gallery.total} {gallery.total === 1 ? "nota" : "notas"}
      </p>

      {gallery.failed ? (
        <p className="field-error" role="alert">Não foi possível carregar as notas. Recarregue a página.</p>
      ) : gallery.items.length ? (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {gallery.items.map((item) => (
            <li className="grid min-w-0 content-start gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-2" key={item.id}>
              <a
                aria-label={`Abrir nota de ${item.description}`}
                className="flex aspect-square min-h-11 w-full items-center justify-center overflow-hidden rounded-lg bg-[var(--surface-muted,transparent)]"
                href={item.url}
                rel="noreferrer"
                target="_blank"
              >
                {item.mimeType === "application/pdf" ? (
                  <span className="grid justify-items-center gap-1 text-[var(--muted)]">
                    <FileText aria-hidden="true" size={40} />
                    <span className="text-sm font-semibold">PDF</span>
                  </span>
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element -- URL assinada privada e temporária; o otimizador do Next não serve
                  <img alt="" className="h-full w-full object-cover" height={200} loading="lazy" src={item.thumbUrl} width={200} />
                )}
              </a>
              <div className="grid min-w-0 gap-0.5 text-sm">
                <Link className="min-h-11 truncate py-2.5 font-semibold text-[var(--accent)]" href={`/obras/${work.id}/despesas/${item.expenseId}`}>
                  {item.description}
                </Link>
                {item.counterparty ? <span className="truncate text-[var(--muted)]">{item.counterparty}</span> : null}
                <span className="text-[var(--muted)]">{formatDateBR(item.occurredOn)}</span>
                <NumericText>{formatBRL(item.amountCents)}</NumericText>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState
          description={search || month ? "Nenhuma nota encontrada para este filtro." : "As fotos anexadas às despesas aparecem aqui."}
          title="Sem notas"
          action={!search && !month && role === "owner" && work.status === "active" ? (
            <Link className="ui-button ui-button-primary" href={`/obras/${work.id}/despesas/nova`}>Lançar despesa</Link>
          ) : undefined}
        />
      )}

      {gallery.pageCount > 1 ? (
        <nav aria-label="Paginação" className="flex items-center justify-between gap-3">
          {gallery.page > 1 ? <Link className="ui-button ui-button-secondary" href={pageHref(gallery.page - 1)}>Anterior</Link> : <span />}
          <span className="text-sm text-[var(--muted)]">Página {gallery.page} de {gallery.pageCount}</span>
          {gallery.page < gallery.pageCount ? <Link className="ui-button ui-button-secondary" href={pageHref(gallery.page + 1)}>Próxima</Link> : <span />}
        </nav>
      ) : null}
    </div>
  );
}
