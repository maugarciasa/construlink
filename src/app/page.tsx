import { readPublicEnvironment } from "@/lib/environment";
import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  Building2,
  CheckCircle2,
  FileCheck2,
  HardHat,
  House,
  Landmark,
  ShieldCheck,
  ShoppingBag,
} from "lucide-react";

export default function Home() {
  let configured = true;
  try {
    readPublicEnvironment({
      NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    });
  } catch {
    configured = false;
  }

  return (
    <div className="min-h-screen flex flex-col bg-[var(--canvas)] text-[var(--text)]">
      {/* Top Navigation */}
      <header className="sticky top-0 z-30 border-b border-[var(--line)] bg-[color-mix(in_srgb,var(--canvas)_92%,transparent)] backdrop-blur-md">
        <div className="h-1 w-full bg-gradient-to-r from-[var(--action)] via-[#38bdf8] to-[var(--accent-soft)]" />
        <div className="mx-auto flex h-18 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link aria-label="Construlink, início" className="flex items-center gap-2.5 sm:gap-3 text-decoration-none" href="/">
            <span className="grid h-10 w-10 place-items-center rounded-2xl bg-gradient-to-b from-[#0077ed] to-[#0062c4] text-white shadow-sm flex-none transition-transform duration-150 active:scale-95">
              <House size={20} strokeWidth={2.2} />
            </span>
            <span className="flex flex-col">
              <span className="text-base font-extrabold tracking-tight">Construlink</span>
              <span className="text-xs text-[var(--muted)] line-clamp-1">Gestão de Obra Residencial</span>
            </span>
          </Link>
          <div className="flex items-center gap-2 sm:gap-3 flex-none">
            {configured ? (
              <Link
                className="inline-flex h-10 items-center justify-center rounded-full bg-[var(--action)] px-4 text-sm font-semibold text-white !text-white shadow-[0_1px_2px_rgba(0,0,0,0.08),0_2px_8px_-1px_rgba(0,113,227,0.28)] transition-all duration-150 hover:bg-[var(--action-hover)] hover:shadow-[0_2px_12px_-2px_rgba(0,113,227,0.38)] active:scale-[0.97] active:bg-[var(--action-active)] whitespace-nowrap tracking-tight"
                href="/entrar"
              >
                Entrar<span className="hidden sm:inline">&nbsp;na área pessoal</span>
                <ArrowRight aria-hidden="true" className="ml-1 sm:ml-1.5" size={15} />
              </Link>
            ) : null}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1">
        {/* Hero Section */}
        <section className="relative overflow-hidden border-b border-[var(--line)] bg-[radial-gradient(ellipse_at_top,_color-mix(in_srgb,var(--accent-soft)_90%,transparent)_0%,_var(--canvas)_70%)] py-20 lg:py-28">
          <div className="mx-auto max-w-5xl px-6 text-center">
            <span className="inline-flex items-center gap-2 rounded-full border border-[color-mix(in_srgb,var(--accent)_30%,transparent)] bg-[var(--accent-soft)] px-3.5 py-1 text-xs font-bold uppercase tracking-wider text-[var(--accent)]">
              <ShieldCheck size={14} />
              Área Privada de Gestão Residencial
            </span>
            <h1 className="mt-6 text-4xl font-extrabold tracking-tight sm:text-5xl lg:text-6xl text-[var(--text)]">
              Construa sua casa com <span className="text-[var(--accent)]">clareza</span>, disciplina financeira e controle técnico.
            </h1>
            <p className="mx-auto mt-6 max-w-2xl text-base sm:text-lg text-[var(--muted)] leading-relaxed">
              O Construlink centraliza orçamento, contas a pagar, cotações de fornecedores, cronograma físico e acervo de garantias da sua construção em uma experiência sem ruído.
            </p>

            <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
              {configured ? (
                <>
                  <Link
                    className="inline-flex h-12 items-center justify-center rounded-full bg-[var(--action)] px-7 text-base font-semibold text-white !text-white shadow-[0_1px_2px_rgba(0,0,0,0.08),0_4px_14px_-2px_rgba(0,113,227,0.32),inset_0_1px_0.5px_rgba(255,255,255,0.25)] transition-all duration-150 hover:bg-[var(--action-hover)] hover:shadow-[0_4px_20px_-2px_rgba(0,113,227,0.45)] active:scale-[0.97] active:bg-[var(--action-active)] tracking-tight"
                    href="/entrar"
                  >
                    Acessar minha obra
                    <ArrowRight className="ml-2" size={18} />
                  </Link>
                  <a
                    className="inline-flex h-12 items-center justify-center rounded-full border border-black/[0.08] dark:border-white/[0.12] bg-black/[0.04] dark:bg-white/[0.08] hover:bg-black/[0.07] dark:hover:bg-white/[0.12] active:bg-black/[0.11] dark:active:bg-white/[0.16] px-7 text-base font-semibold text-[var(--text)] shadow-[0_1px_2px_rgba(0,0,0,0.03)] backdrop-blur-md transition-all duration-150 active:scale-[0.97] tracking-tight"
                    href="#pilares"
                  >
                    Conhecer os recursos
                  </a>
                </>
              ) : (
                <div className="rounded-xl border border-[var(--danger)] bg-[color-mix(in_srgb,var(--danger)_10%,var(--surface))] p-4 text-sm font-medium text-[var(--danger)]" role="alert">
                  Configuração do Supabase ausente ou inválida. Configure o arquivo .env.local conforme indicado na documentação.
                </div>
              )}
            </div>

            {/* Micro proof badges */}
            <div className="mt-12 flex flex-wrap items-center justify-center gap-6 text-xs text-[var(--muted)]">
              <span className="flex items-center gap-1.5"><CheckCircle2 className="text-[var(--accent)]" size={15} /> Regime de caixa e competência</span>
              <span className="flex items-center gap-1.5"><CheckCircle2 className="text-[var(--accent)]" size={15} /> Cotações comparativas</span>
              <span className="flex items-center gap-1.5"><CheckCircle2 className="text-[var(--accent)]" size={15} /> PWA com suporte offline</span>
              <span className="flex items-center gap-1.5"><CheckCircle2 className="text-[var(--accent)]" size={15} /> Exportações em PDF e Excel</span>
            </div>
          </div>
        </section>

        {/* Pillars / Feature Grid */}
        <section className="py-20 lg:py-24" id="pilares">
          <div className="mx-auto max-w-6xl px-6">
            <div className="text-center max-w-2xl mx-auto">
              <span className="text-xs font-bold uppercase tracking-widest text-[var(--accent)]">Engenharia e Controle</span>
              <h2 className="mt-2 text-3xl font-bold tracking-tight text-[var(--text)] sm:text-4xl">
                Tudo o que sua obra precisa para não estourar custos
              </h2>
              <p className="mt-4 text-base text-[var(--muted)]">
                Criado com base nas dores reais de quem constrói e precisa de visibilidade transparente para cada centavo investido.
              </p>
            </div>

            <div className="mt-14 grid gap-8 sm:grid-cols-2 lg:grid-cols-3">
              {/* Card 1 */}
              <div className="group rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-6 shadow-sm transition hover:shadow-md hover:border-[color-mix(in_srgb,var(--accent)_40%,var(--line))]">
                <div className="grid h-12 w-12 place-items-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
                  <Landmark size={24} />
                </div>
                <h3 className="mt-5 text-lg font-bold text-[var(--text)]">Finanças em Dois Regimes</h3>
                <p className="mt-2 text-sm text-[var(--muted)] leading-relaxed">
                  Não confunda dinheiro que saiu do bolso com custo de material aceito. Saiba exatamente suas obrigações futuras, saldo real em conta e compromissos abertos.
                </p>
              </div>

              {/* Card 2 */}
              <div className="group rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-6 shadow-sm transition hover:shadow-md hover:border-[color-mix(in_srgb,var(--accent)_40%,var(--line))]">
                <div className="grid h-12 w-12 place-items-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
                  <ShoppingBag size={24} />
                </div>
                <h3 className="mt-5 text-lg font-bold text-[var(--text)]">Cotações & Compras</h3>
                <p className="mt-2 text-sm text-[var(--muted)] leading-relaxed">
                  Compare orçamentos de fornecedores com frete, desconto e condições antes de emitir pedidos. Histórico preservado para cada etapa da edificação.
                </p>
              </div>

              {/* Card 3 */}
              <div className="group rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-6 shadow-sm transition hover:shadow-md hover:border-[color-mix(in_srgb,var(--accent)_40%,var(--line))]">
                <div className="grid h-12 w-12 place-items-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
                  <Building2 size={24} />
                </div>
                <h3 className="mt-5 text-lg font-bold text-[var(--text)]">Evolução por Ambientes</h3>
                <p className="mt-2 text-sm text-[var(--muted)] leading-relaxed">
                  Acompanhe cada etapa (fundação, estrutura, acabamentos) e ambiente da residência com medições precisas para liberação justa de pagamentos.
                </p>
              </div>

              {/* Card 4 */}
              <div className="group rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-6 shadow-sm transition hover:shadow-md hover:border-[color-mix(in_srgb,var(--accent)_40%,var(--line))]">
                <div className="grid h-12 w-12 place-items-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
                  <HardHat size={24} />
                </div>
                <h3 className="mt-5 text-lg font-bold text-[var(--text)]">Gestão de Profissionais</h3>
                <p className="mt-2 text-sm text-[var(--muted)] leading-relaxed">
                  Contratos de mão de obra com medições vinculadas a parcelas acordadas, evitando pagamentos adiantados sem a entrega do serviço correspondente.
                </p>
              </div>

              {/* Card 5 */}
              <div className="group rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-6 shadow-sm transition hover:shadow-md hover:border-[color-mix(in_srgb,var(--accent)_40%,var(--line))]">
                <div className="grid h-12 w-12 place-items-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
                  <FileCheck2 size={24} />
                </div>
                <h3 className="mt-5 text-lg font-bold text-[var(--text)]">Documentos & Garantias</h3>
                <p className="mt-2 text-sm text-[var(--muted)] leading-relaxed">
                  Armazenamento seguro de plantas, projetos executivos, ARTs, notas fiscais e alertas automáticos de prazos de garantia para revestimentos e instalações.
                </p>
              </div>

              {/* Card 6 */}
              <div className="group rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-6 shadow-sm transition hover:shadow-md hover:border-[color-mix(in_srgb,var(--accent)_40%,var(--line))]">
                <div className="grid h-12 w-12 place-items-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
                  <BarChart3 size={24} />
                </div>
                <h3 className="mt-5 text-lg font-bold text-[var(--text)]">Relatórios & Projeção Final</h3>
                <p className="mt-2 text-sm text-[var(--muted)] leading-relaxed">
                  Painéis analíticos com Curva ABC, estimativa de conclusão e exportação instantânea de demonstrativos contábeis em PDF e planilha Excel.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-[var(--line)] bg-[var(--surface)] py-10">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-6 sm:flex-row text-xs text-[var(--muted)]">
          <div className="flex items-center gap-2">
            <span className="grid h-6 w-6 place-items-center rounded-md bg-gradient-to-br from-[var(--action)] to-[var(--brand-navy)] text-white">
              <House size={14} />
            </span>
            <span className="font-bold text-[var(--text)]">Construlink</span>
            <span>— Acompanhamento Pessoal de Obras</span>
          </div>
          <div>
            Privacidade preservada · Dados protegidos sob RLS
          </div>
        </div>
      </footer>
    </div>
  );
}
