import Link from "next/link";
import { ArrowRight, Building2, HardHat, House, Plus, Settings2 } from "lucide-react";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { Badge, Card } from "@/components/ui";
import { ReactivateWorkButton } from "@/modules/works/work-lifecycle";

export default async function WorksPage() {
  const supabase = await createSupabaseServerClient();
  const { data: works, error } = await supabase
    .from("works")
    .select("id, name, status, characteristics, updated_at")
    .order("created_at", { ascending: false });
  const activeWorks = (works ?? []).filter((work) => work.status !== "archived");
  const archivedWorks = (works ?? []).filter((work) => work.status === "archived");

  return (
    <div className="grid gap-8">
      {/* Page Header */}
      <div className="ui-page-header">
        <div>
          <p className="ui-page-eyebrow">Painel Geral</p>
          <h1 className="ui-page-title">Suas Obras</h1>
          <p className="ui-page-description">
            Selecione uma obra para acessar o acompanhamento financeiro, cronograma físico e documentos técnicos.
          </p>
        </div>
        <div className="ui-page-actions">
          <Link
            className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[var(--action)] px-4 text-sm font-bold text-white shadow-sm transition hover:bg-[var(--action-hover)]"
            href="/obras/nova"
          >
            <Plus size={18} />
            <span>Cadastrar nova obra</span>
          </Link>
        </div>
      </div>

      {error ? (
        <div
          className="rounded-xl border border-[var(--danger)] bg-[color-mix(in_srgb,var(--danger)_10%,var(--surface))] p-4 text-sm font-medium text-[var(--danger)]"
          role="alert"
        >
          Não foi possível carregar suas obras. Tente atualizar a página.
        </div>
      ) : null}

      {activeWorks.length ? (
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {activeWorks.map((work) => {
            const characteristics = (work.characteristics && typeof work.characteristics === "object"
              ? work.characteristics
              : {}) as Record<string, unknown>;
            const lot = (characteristics.lot && typeof characteristics.lot === "object"
              ? characteristics.lot
              : {}) as Record<string, unknown>;
            const buildingType = typeof characteristics.buildingType === "string"
              ? characteristics.buildingType
              : "Residência unifamiliar";
            const lotWidth = lot.widthM ? `${lot.widthM}m` : null;
            const lotLength = lot.lengthM ? `${lot.lengthM}m` : null;
            const lotDimension = lotWidth && lotLength ? `Terreno ${lotWidth} × ${lotLength}` : null;

            return (
              <Card
                className="group flex flex-col justify-between hover:border-[color-mix(in_srgb,var(--accent)_45%,var(--line))] hover:shadow-md transition-all duration-200"
                key={work.id}
              >
                <div className="grid gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="grid h-10 w-10 place-items-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)] group-hover:scale-105 transition">
                      <House size={20} strokeWidth={2.2} />
                    </span>
                    <Badge variant={work.status === "active" ? "success" : "neutral"}>
                      {work.status === "active" ? "Ativa" : work.status}
                    </Badge>
                  </div>

                  <div>
                    <h2 className="text-xl font-bold tracking-tight text-[var(--text)] group-hover:text-[var(--accent)] transition">
                      <Link href={`/obras/${work.id}`}>{work.name}</Link>
                    </h2>
                    <p className="mt-1 text-xs text-[var(--muted)] flex items-center gap-1.5">
                      <Building2 size={13} />
                      <span>{buildingType}</span>
                    </p>
                    {lotDimension ? (
                      <p className="mt-0.5 text-xs text-[var(--muted)] flex items-center gap-1.5">
                        <HardHat size={13} />
                        <span>{lotDimension}</span>
                      </p>
                    ) : null}
                  </div>
                </div>

                <div className="mt-6 pt-4 border-t border-[var(--line)] flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1">
                    <Link
                      className="inline-flex min-h-[44px] items-center gap-1.5 px-2 py-1 text-xs font-semibold text-[var(--muted)] hover:text-[var(--accent)] transition"
                      href={`/configuracoes?workId=${work.id}`}
                      title="Configurações da obra"
                    >
                      <Settings2 aria-hidden="true" size={15} />
                      <span>Ajustes</span>
                    </Link>
                  </div>

                  <Link
                    className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-[var(--action)] px-3.5 text-xs font-bold text-white shadow-xs transition hover:bg-[var(--action-hover)]"
                    href={`/obras/${work.id}`}
                  >
                    <span>Abrir painel</span>
                    <ArrowRight aria-hidden="true" size={15} />
                  </Link>
                </div>
              </Card>
            );
          })}

          {/* New Work Fast Card */}
          <Link
            className="flex min-h-[14rem] flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-[var(--line)] bg-[color-mix(in_srgb,var(--surface)_50%,transparent)] p-6 text-center transition hover:border-[var(--accent)] hover:bg-[var(--accent-soft)]/20"
            href="/obras/nova"
          >
            <span className="grid h-12 w-12 place-items-center rounded-2xl bg-[var(--surface-soft)] text-[var(--muted)]">
              <Plus size={24} />
            </span>
            <div>
              <span className="text-sm font-bold text-[var(--text)]">Cadastrar nova obra</span>
              <p className="mt-1 text-xs text-[var(--muted)]">Iniciar acompanhamento de outro projeto</p>
            </div>
          </Link>
        </div>
      ) : (
        <div className="grid justify-items-center gap-4 rounded-2xl border border-dashed border-[var(--line)] bg-[var(--surface)] p-12 text-center">
          <span className="grid h-16 w-16 place-items-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)]">
            <Building2 size={32} />
          </span>
          <div className="max-w-md">
            <h2 className="text-xl font-bold tracking-tight text-[var(--text)]">Sua primeira obra</h2>
            <p className="mt-2 text-sm text-[var(--muted)] leading-relaxed">
              Cadastre o nome do projeto e os dados do terreno para começar a lançar o orçamento e registrar despesas.
            </p>
          </div>
          <Link
            className="mt-2 inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[var(--action)] px-5 text-sm font-bold text-white shadow-sm transition hover:bg-[var(--action-hover)]"
            href="/obras/nova"
          >
            <Plus size={18} />
            <span>Cadastrar primeira obra</span>
          </Link>
        </div>
      )}

      {archivedWorks.length ? (
        <details className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4">
          <summary className="cursor-pointer select-none text-sm font-semibold text-[var(--muted)]">Obras arquivadas ({archivedWorks.length})</summary>
          <ul className="mt-3 grid gap-2">
            {archivedWorks.map((work) => (
              <li className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--line)] px-3 py-2" key={work.id}>
                <Link className="text-sm font-semibold text-[var(--text)] hover:text-[var(--accent)]" href={`/obras/${work.id}`}>{work.name}</Link>
                <ReactivateWorkButton workId={work.id} />
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}
