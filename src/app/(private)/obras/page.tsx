import Link from "next/link";
import { ArrowRight, Building2 } from "lucide-react";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { Badge, Card } from "@/components/ui";
import { formatBRL } from "@/lib/format";
import { NewWorkDialog } from "@/modules/works/new-work-dialog";
import { loadWorkList } from "@/modules/works/queries";

export const metadata = { title: "Suas obras" };

export default async function WorksPage() {
  const db = await createSupabaseServerClient();
  // works and memberships come from the layout's read (same request, deduped by cache())
  const [{ works: worksResult, memberships: { data: memberships } }, totalsResult, { data: claims }] = await Promise.all([
    loadWorkList(),
    db.from("work_month_totals").select("work_id, spent_cents"),
    db.auth.getClaims(),
  ]);
  const userId = claims?.claims.sub;
  // lançador não vê agregados de dinheiro
  const launcherWorkIds = new Set((memberships ?? []).filter((m) => m.user_id === userId && m.role === "launcher").map((m) => m.work_id));
  const spentByWork = new Map<string, number>();
  for (const row of totalsResult.data ?? []) {
    if (row.work_id) spentByWork.set(row.work_id, (spentByWork.get(row.work_id) ?? 0) + (row.spent_cents ?? 0));
  }
  // failed totals render no amount instead of R$ 0,00
  const totalsFailed = Boolean(totalsResult.error);
  const works = worksResult.data ?? [];
  const active = works.filter((work) => work.status !== "archived");
  const archived = works.filter((work) => work.status === "archived");

  return (
    <div className="grid gap-8">
      <div className="ui-page-header">
        <div>
          <p className="ui-page-eyebrow">Painel geral</p>
          <h1 className="ui-page-title">Suas obras</h1>
          <p className="ui-page-description">Escolha uma obra para ver e lançar os gastos.</p>
        </div>
        <div className="ui-page-actions">
          <NewWorkDialog />
        </div>
      </div>

      {worksResult.error ? (
        <p className="field-error" role="alert">Não foi possível carregar suas obras. Atualize a página.</p>
      ) : totalsFailed ? (
        <p className="field-error" role="alert">Não foi possível carregar os gastos das obras. Atualize a página.</p>
      ) : null}

      {worksResult.error ? null : active.length ? (
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {active.map((work) => (
            <Card className="relative grid gap-4" key={work.id}>
              <div className="flex items-center justify-between gap-2">
                <span aria-hidden="true" className="grid h-10 w-10 place-items-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
                  <Building2 size={20} />
                </span>
                {work.owner_id === userId ? <Badge variant="success">Ativa</Badge> : <Badge variant="info">Compartilhada</Badge>}
              </div>
              <div>
                <h2 className="text-xl font-bold tracking-tight">
                  {/* O link do nome cobre o cartão inteiro; "Abrir" (relative) continua acima dele. */}
                  <Link className="after:absolute after:inset-0 after:rounded-2xl" href={`/obras/${work.id}`}>{work.name}</Link>
                </h2>
                {launcherWorkIds.has(work.id) || totalsFailed ? null : <p className="mt-1 text-sm text-[var(--muted)]">Gasto total: <strong>{formatBRL(spentByWork.get(work.id) ?? 0)}</strong></p>}
              </div>
              <Link className="relative inline-flex min-h-[44px] items-center gap-1.5 justify-self-start text-sm font-bold text-[var(--accent)]" href={`/obras/${work.id}`}>
                <span>Abrir</span>
                <ArrowRight aria-hidden="true" size={15} />
              </Link>
            </Card>
          ))}
        </div>
      ) : (
        <div className="grid justify-items-center gap-3 rounded-2xl border border-dashed border-[var(--line)] p-12 text-center">
          <h2 className="text-xl font-bold">Sua primeira obra</h2>
          <p className="text-sm text-[var(--muted)]">Crie a obra com um nome e comece a lançar despesas.</p>
        </div>
      )}

      {archived.length ? (
        <details className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4">
          <summary className="cursor-pointer text-sm font-semibold text-[var(--muted)]">Obras arquivadas ({archived.length})</summary>
          <ul className="mt-3 grid gap-2">
            {archived.map((work) => (
              <li className="flex items-center justify-between gap-3 rounded-xl border border-[var(--line)] px-3 py-2" key={work.id}>
                <span className="flex min-w-0 flex-wrap items-center gap-2">
                  <Link className="text-sm font-semibold" href={`/obras/${work.id}`}>{work.name}</Link>
                  {work.owner_id === userId ? null : <Badge variant="info">Compartilhada</Badge>}
                </span>
                {launcherWorkIds.has(work.id) || totalsFailed ? null : <span className="text-sm text-[var(--muted)]">{formatBRL(spentByWork.get(work.id) ?? 0)}</span>}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}
