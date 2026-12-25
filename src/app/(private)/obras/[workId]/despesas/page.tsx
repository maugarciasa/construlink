import Form from "next/form";
import Link from "next/link";
import { z } from "zod";
import { MAX_EXPENSE_SEARCH } from "@/modules/expenses/schema";
import { Package, Plus, Receipt, Search, X } from "lucide-react";
import { Badge, EmptyState, LoadError, NumericText, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui";
import { MONTH_PATTERN } from "@/lib/dates";
import { formatBRL, formatDateBR, todayISO } from "@/lib/format";
import { paymentBadge } from "@/modules/dashboard/payables";
import { CollapsibleFilters } from "@/modules/expenses/collapsible-filters";
import { MarkPaidButton } from "@/modules/expenses/mark-paid-button";
import { ProductConsolidation } from "@/modules/expenses/product-consolidation";
import { formatQuantityBR } from "@/modules/expenses/products";
import {
  EXPENSE_PAGE_SIZE,
  getWorkProductSummary,
  listExpensesFilteredPage,
  listWorkProducts,
} from "@/modules/expenses/service";
import { SITUATIONS } from "@/modules/reports/build-report";
import { canLaunchExpense, canSeeMoney } from "@/modules/sharing/access";
import { listCategories, loadWorkData } from "@/modules/works/queries";

type Situation = keyof typeof SITUATIONS;

export const metadata = { title: "Despesas" };

export default async function ExpensesPage({
  params,
  searchParams,
}: {
  params: Promise<{ workId: string }>;
  searchParams: Promise<{ mes?: string; categoria?: string; situacao?: string; produto?: string; visao?: string; pagina?: string; busca?: string }>;
}) {
  const { workId } = await params;
  const { mes, categoria, situacao, produto, visao, pagina, busca } = await searchParams;
  const month = mes && MONTH_PATTERN.test(mes) ? mes : "";
  const categoryId = z.uuid().safeParse(categoria).success ? categoria : undefined;
  const productId = z.uuid().safeParse(produto).success ? produto : undefined;
  const situation: Situation | "" = situacao === "pagas" || situacao === "a-pagar" ? situacao : "";
  const today = todayISO();
  const currentMonth = today.slice(0, 7);
  const requested = Number.parseInt(pagina ?? "1", 10);
  const wantsProducts = visao === "produtos";
  // "Por produto" tem a própria busca, na tabela
  const search = wantsProducts || typeof busca !== "string" ? "" : busca.trim().slice(0, MAX_EXPENSE_SEARCH);

  const { work, role, data: [loadedExpenses, categoriesResult, workProducts = [], loadedSummary = null] } = await loadWorkData(workId, (db) =>
    Promise.all([
      wantsProducts
        ? Promise.resolve(null)
        : listExpensesFilteredPage(db, workId, { month, categoryId, productId, situation: situation || undefined, search: search || undefined }, requested),
      listCategories(db, workId),
      wantsProducts ? Promise.resolve([]) : listWorkProducts(db, workId, false),
      wantsProducts
        ? getWorkProductSummary(db, workId, { month, categoryId, situation: situation || undefined })
        : Promise.resolve(null),
    ]),
  );

  const seeMoney = canSeeMoney(role);
  const view = seeMoney && wantsProducts ? "produtos" : "lancamentos";
  const canEdit = role === "owner";
  const canLaunch = canLaunchExpense(role);
  const categories = categoriesResult?.data ?? [];
  const categoryName = new Map(categories.map((c) => [c.id, c.name]));
  const productNameById = new Map(workProducts.map((p) => [p.id, p.name]));
  const activeProductName = productId ? productNameById.get(productId) : undefined;
  const newHref = `/obras/${work.id}/despesas/nova`;

  function buildHref(overrides: { view?: "lancamentos" | "produtos"; clearProduct?: boolean; page?: number }) {
    const query = new URLSearchParams();
    const nextView = overrides.view ?? view;
    if (nextView === "produtos") query.set("visao", "produtos");
    if (month) query.set("mes", month);
    if (categoryId) query.set("categoria", categoryId);
    if (situation) query.set("situacao", situation);
    if (nextView === "lancamentos" && productId && !overrides.clearProduct) query.set("produto", productId);
    if (nextView === "lancamentos" && search) query.set("busca", search);
    if (overrides.page && overrides.page > 1) query.set("pagina", String(overrides.page));
    const text = query.toString();
    return text ? `/obras/${work.id}/despesas?${text}` : `/obras/${work.id}/despesas`;
  }

  const expenses = loadedExpenses?.expenses ?? [];
  const loadFailed = view === "lancamentos" ? loadedExpenses === null : loadedSummary === null;
  const total = loadedExpenses?.totalCents ?? 0;
  const count = loadedExpenses?.count ?? 0;
  const totalLabel = activeProductName
    ? `Total em ${activeProductName}`
    : situation === "pagas"
      ? "Total pago"
      : situation === "a-pagar"
        ? "Saldo a pagar"
        : "Total";
  const panelFiltered = Boolean(month || categoryId || situation || (view === "lancamentos" && productId));
  const filtered = panelFiltered || Boolean(search);
  /** Os atalhos trocam o filtro e mantêm o texto buscado; "Todas" limpa tudo. */
  const quickHref = (filter: string) => `/obras/${work.id}/despesas?${view === "produtos" ? "visao=produtos&" : ""}${filter}${search ? `&busca=${encodeURIComponent(search)}` : ""}`;
  // Filtro que um atalho rápido já expressa não precisa abrir o painel; qualquer outro abre, para o "Limpar" aparecer.
  const chipOnly = !categoryId && !productId && ((situation && !month) || (month === currentMonth && !situation));
  const pageCount = Math.max(1, Math.ceil(count / EXPENSE_PAGE_SIZE));
  const page = loadedExpenses?.page ?? 1;

  return (
    <div className="grid gap-3 sm:gap-5">
      <div className="ui-page-header">
        <div>
          <p className="ui-page-eyebrow">{work.name}</p>
          <h1 className="ui-page-title">Despesas</h1>
        </div>
        {canLaunch && work.status === "active" ? (
          <div className="ui-page-actions desktop-only">
            <Link className="ui-button ui-button-primary" href={newHref}>
              <Plus aria-hidden="true" size={18} />
              <span>Nova despesa</span>
            </Link>
          </div>
        ) : null}
      </div>

      {seeMoney ? (
        <div
          aria-label="Visão do módulo de despesas"
          className="inline-flex flex-wrap w-full sm:w-auto justify-self-start rounded-xl border border-[var(--line)] bg-[var(--surface-soft)] p-1 text-sm"
          role="navigation"
        >
          <Link
            aria-current={view === "lancamentos" ? "page" : undefined}
            className={`inline-flex min-h-11 flex-auto sm:flex-none items-center justify-center gap-2 rounded-lg px-3 sm:px-4 font-semibold whitespace-nowrap transition-colors ${
              view === "lancamentos"
                ? "bg-[var(--surface)] text-[var(--text)] shadow-xs"
                : "text-[var(--muted)] hover:text-[var(--text)]"
            }`}
            href={buildHref({ view: "lancamentos" })}
          >
            <Receipt aria-hidden="true" size={16} />
            <span>Lançamentos</span>
          </Link>
          <Link
            aria-current={view === "produtos" ? "page" : undefined}
            className={`inline-flex min-h-11 flex-auto sm:flex-none items-center justify-center gap-2 rounded-lg px-3 sm:px-4 font-semibold whitespace-nowrap transition-colors ${
              view === "produtos"
                ? "bg-[var(--surface)] text-[var(--text)] shadow-xs"
                : "text-[var(--muted)] hover:text-[var(--text)]"
            }`}
            href={buildHref({ view: "produtos" })}
          >
            <Package aria-hidden="true" size={16} />
            <span>Por produto</span>
          </Link>
        </div>
      ) : null}

      {view === "lancamentos" ? (
        <Form action={`/obras/${work.id}/despesas`} className="flex gap-2 sm:max-w-xl" key={`busca|${month}|${categoryId ?? ""}|${productId ?? ""}|${situation}|${search}`} role="search">
          {month ? <input name="mes" type="hidden" value={month} /> : null}
          {categoryId ? <input name="categoria" type="hidden" value={categoryId} /> : null}
          {productId ? <input name="produto" type="hidden" value={productId} /> : null}
          {situation ? <input name="situacao" type="hidden" value={situation} /> : null}
          <input
            aria-label="Buscar despesa"
            autoComplete="off"
            className="ui-input min-w-0 flex-1"
            defaultValue={search}
            enterKeyHint="search"
            maxLength={MAX_EXPENSE_SEARCH}
            name="busca"
            placeholder="Descrição, fornecedor…"
            type="search"
          />
          <button aria-label="Buscar" className="ui-button ui-button-secondary ui-button-icon shrink-0" type="submit">
            <Search aria-hidden="true" size={18} />
          </button>
        </Form>
      ) : null}

      {/* Atalhos de filtros rápidos com um toque para polegar */}
      <div aria-label="Filtros rápidos" className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs sm:text-sm no-scrollbar" role="navigation">
        <Link
          className={`inline-flex min-h-11 items-center rounded-full px-3.5 py-1.5 font-semibold transition-colors shrink-0 ${
            !filtered
              ? "bg-[var(--action)] text-white shadow-xs"
              : "border border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--text)]"
          }`}
          href={view === "produtos" ? `/obras/${work.id}/despesas?visao=produtos` : `/obras/${work.id}/despesas`}
        >
          Todas
        </Link>
        <Link
          className={`inline-flex min-h-11 items-center rounded-full px-3.5 py-1.5 font-semibold transition-colors shrink-0 ${
            situation === "a-pagar" && !categoryId && !month && !productId
              ? "bg-[var(--action)] text-white shadow-xs"
              : "border border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--text)]"
          }`}
          href={quickHref("situacao=a-pagar")}
        >
          A pagar
        </Link>
        <Link
          className={`inline-flex min-h-11 items-center rounded-full px-3.5 py-1.5 font-semibold transition-colors shrink-0 ${
            situation === "pagas" && !categoryId && !month && !productId
              ? "bg-[var(--action)] text-white shadow-xs"
              : "border border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--text)]"
          }`}
          href={quickHref("situacao=pagas")}
        >
          Pagas
        </Link>
        <Link
          className={`inline-flex min-h-11 items-center rounded-full px-3.5 py-1.5 font-semibold transition-colors shrink-0 ${
            month === currentMonth && !situation && !categoryId && !productId
              ? "bg-[var(--action)] text-white shadow-xs"
              : "border border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--text)]"
          }`}
          href={quickHref(`mes=${currentMonth}`)}
        >
          Este mês
        </Link>
        {view === "lancamentos" && activeProductName ? (
          <Link
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-[var(--action)] bg-[var(--surface-soft)] px-3.5 py-1.5 font-semibold text-[var(--accent)] shrink-0"
            href={buildHref({ clearProduct: true })}
          >
            <span>Produto: {activeProductName}</span>
            <X aria-hidden="true" size={14} />
          </Link>
        ) : null}
      </div>

      <CollapsibleFilters
        active={[month, categoryId, situation, view === "lancamentos" ? productId : undefined].filter(Boolean).length}
        defaultOpen={panelFiltered && !chipOnly}
      >
        <Form
          action={`/obras/${work.id}/despesas`}
          className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3 grid grid-cols-2 gap-2.5 sm:p-3.5 sm:flex sm:flex-wrap sm:items-end sm:gap-3"
          key={`${view}|${month}|${categoryId ?? ""}|${productId ?? ""}|${situation}|${search}`}
        >
          {view === "produtos" ? <input name="visao" type="hidden" value="produtos" /> : null}
          {search ? <input name="busca" type="hidden" value={search} /> : null}
          <label className="grid min-w-0 overflow-hidden gap-1 text-xs font-semibold text-[var(--muted)] sm:text-sm sm:text-[var(--text)] sm:gap-1.5">
            Mês
            <input className="ui-input w-full min-w-0" defaultValue={month} name="mes" type="month" />
          </label>
          <label className="grid min-w-0 overflow-hidden gap-1 text-xs font-semibold text-[var(--muted)] sm:text-sm sm:text-[var(--text)] sm:gap-1.5">
            Categoria
            <select className="ui-input w-full min-w-0 sm:min-w-[10rem]" defaultValue={categoryId ?? ""} name="categoria">
              <option value="">Todas</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          {view === "lancamentos" && workProducts.length > 0 ? (
            <label className="col-span-2 sm:col-span-1 grid min-w-0 overflow-hidden gap-1 text-xs font-semibold text-[var(--muted)] sm:text-sm sm:text-[var(--text)] sm:gap-1.5">
              Produto
              <select className="ui-input w-full min-w-0 sm:min-w-[11rem]" defaultValue={productId ?? ""} name="produto">
                <option value="">Todos</option>
                {workProducts.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>
          ) : null}
          <label className={`${filtered ? "col-span-2" : ""} grid min-w-0 gap-1 text-xs font-semibold text-[var(--muted)] sm:text-sm sm:text-[var(--text)] sm:gap-1.5 sm:col-span-1`}>
            Situação
            <select className="ui-input w-full min-w-0" defaultValue={situation} name="situacao">
              <option value="">Todas</option>
              {Object.entries(SITUATIONS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <div className={`${filtered ? "col-span-2" : ""} flex items-end gap-2.5 min-w-0`}>
            <button className="ui-button ui-button-secondary flex-1 sm:flex-none" type="submit">Filtrar</button>
            {filtered ? (
              <Link
                className="ui-button ui-button-quiet flex-1 sm:flex-none"
                href={view === "produtos" ? `/obras/${work.id}/despesas?visao=produtos` : `/obras/${work.id}/despesas`}
              >
                Limpar
              </Link>
            ) : null}
          </div>
        </Form>
      </CollapsibleFilters>

      {view === "produtos" ? (
        loadFailed || !loadedSummary ? (
          <LoadError>Não foi possível carregar o resumo por produto.</LoadError>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-4 py-2.5 text-sm">
              <span className="text-[var(--muted)]">
                <strong className="text-[var(--text)] tabular-nums">{loadedSummary.products.length}</strong>{" "}
                {loadedSummary.products.length === 1 ? "produto" : "produtos"}
              </span>
              <span className="text-[var(--muted)]">
                Total em produtos:{" "}
                <strong className="text-[var(--text)]"><NumericText>{formatBRL(loadedSummary.totalProductsCents)}</NumericText></strong>
              </span>
            </div>
            <ProductConsolidation
              canManage={canEdit && work.status === "active"}
              categories={categories}
              filterParams={{ month, categoryId, situation: situation || undefined }}
              summary={loadedSummary}
              workId={work.id}
            />
          </>
        )
      ) : (
        <>
          {!loadFailed ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-4 py-2.5 text-sm text-[var(--muted)]">
              <span>
                <strong className="text-[var(--text)] tabular-nums">{count}</strong> {count === 1 ? "despesa" : "despesas"}
              </span>
              {role === "launcher" ? null : (
                <span>
                  {totalLabel}: <strong className="text-[var(--text)]"><NumericText>{formatBRL(total)}</NumericText></strong>
                </span>
              )}
            </div>
          ) : null}

          {loadFailed ? (
            <LoadError>Não foi possível carregar as despesas.</LoadError>
          ) : expenses.length ? (
            <Table caption="Despesas da obra" className="data-table-expenses">
              <TableHead>
                <TableRow>
                  <TableHeader>Data</TableHeader>
                  <TableHeader>Descrição</TableHeader>
                  <TableHeader>Categoria</TableHeader>
                  <TableHeader>Fornecedor</TableHeader>
                  <TableHeader numeric>Valor</TableHeader>
                  <TableHeader>Situação</TableHeader>
                </TableRow>
              </TableHead>
              <TableBody>
                {expenses.map((e) => {
                  const badge = paymentBadge(e.paid, e.due_on, today, e.paid_cents);
                  const shownAmount = productId && typeof e.product_total_cents === "number" ? e.product_total_cents : e.amount_cents;
                  return (
                    <TableRow key={e.id}>
                      <TableCell label="Data">{formatDateBR(e.occurred_on)}</TableCell>
                      <TableCell label="Descrição">
                        <div className="grid gap-1">
                          <Link className="inline-flex min-h-[44px] items-center font-semibold text-[var(--accent)]" href={`/obras/${work.id}/despesas/${e.id}`}>
                            {e.description}
                          </Link>
                          {e.items.length > 0 ? (
                            <p className="text-xs text-[var(--muted)] tabular-nums">
                              {e.items.slice(0, 2).map((item, idx) => (
                                <span key={`${item.productId}-${idx}`}>
                                  {idx > 0 ? " · " : ""}
                                  {item.productName} ({formatQuantityBR(item.quantity)} {item.unit} × {formatBRL(item.unitPriceCents)})
                                </span>
                              ))}
                              {e.items.length > 2 ? ` · +${e.items.length - 2}` : ""}
                            </p>
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell label="Categoria">{categoryName.get(e.category_id) ?? ""}</TableCell>
                      <TableCell label="Fornecedor">{e.counterparty ?? ""}</TableCell>
                      <TableCell label="Valor" numeric>
                        <div className="grid justify-items-end">
                          <span>{formatBRL(shownAmount)}</span>
                          {productId && typeof e.product_total_cents === "number" && e.product_total_cents !== e.amount_cents ? (
                            <span className="text-xs font-normal text-[var(--muted)]">Nota: {formatBRL(e.amount_cents)}</span>
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell label="Situação">
                        {badge ? (
                          <div className="expense-payment">
                            <Badge className="payment-badge" variant={badge.variant}>{badge.label}</Badge>
                            {e.partial ? (
                              <p className="text-sm text-[var(--muted)]">
                                Pago <NumericText>{formatBRL(e.paid_cents)}</NumericText> · Saldo <NumericText>{formatBRL(e.amount_cents - e.paid_cents)}</NumericText>
                              </p>
                            ) : null}
                            {canEdit && work.status === "active" && e.partial && e.amount_cents > e.paid_cents ? (
                              <Link aria-label={`Registrar pagamento: ${e.description}`} className="ui-button ui-button-secondary relative z-10" href={`/obras/${work.id}/despesas/${e.id}#pagamento-form`}>Registrar pagamento</Link>
                            ) : canEdit && work.status === "active" ? (
                              <MarkPaidButton description={e.description} expenseId={e.id} workId={work.id} />
                            ) : null}
                          </div>
                        ) : null}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          ) : (
            <EmptyState
              action={
                filtered ? (
                  <Link className="ui-button ui-button-secondary" href={`/obras/${work.id}/despesas`}>{search && !panelFiltered ? "Limpar busca" : "Limpar filtro"}</Link>
                ) : canLaunch && work.status === "active" ? (
                  <Link className="ui-button ui-button-primary" href={newHref}>Lançar despesa</Link>
                ) : undefined
              }
              description={
                search
                  ? `Nenhuma despesa encontrada para "${search}"${panelFiltered ? " com este filtro" : ""}.`
                  : filtered
                  ? "Nenhuma despesa encontrada para este filtro."
                  : !seeMoney // o lançador só vê o que ele mesmo lançou: a obra pode ter despesas de outros
                    ? work.status === "archived" ? "Você não lançou despesas nesta obra. Ela está arquivada." : "Você ainda não lançou despesas nesta obra."
                    : work.status === "archived"
                      ? "Esta obra está arquivada e não possui despesas registradas."
                      : "Nenhuma despesa registrada nesta obra ainda."
              }
              title="Sem despesas"
            />
          )}

          {pageCount > 1 ? (
            <nav aria-label="Paginação" className="flex items-center justify-between gap-3">
              {page > 1 ? <Link className="ui-button ui-button-secondary" href={buildHref({ page: page - 1 })}>Anterior</Link> : <span />}
              <span className="text-sm text-[var(--muted)]">Página {page} de {pageCount}</span>
              {page < pageCount ? <Link className="ui-button ui-button-secondary" href={buildHref({ page: page + 1 })}>Próxima</Link> : <span />}
            </nav>
          ) : null}
        </>
      )}
    </div>
  );
}
