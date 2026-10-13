import { readPublicEnvironment } from "@/lib/environment";
import Image from "next/image";
import Link from "next/link";
import { Camera, Mic } from "lucide-react";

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
    <div className="min-h-dvh flex flex-col bg-[var(--canvas)] text-[var(--text)]">
      <header className="sticky top-0 z-30 border-b border-[var(--line)] bg-[color-mix(in_srgb,var(--canvas)_92%,transparent)] backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link aria-label="Construlink, início" className="flex min-h-11 items-center gap-2.5 text-decoration-none" href="/">
            <Image
              alt=""
              aria-hidden="true"
              className="h-9 w-9 flex-none rounded-xl border border-[var(--line)] bg-white object-cover shadow-xs"
              height={36}
              src="/icons/icon-192.png"
              unoptimized
              width={36}
            />
            <span className="flex flex-col">
              <span className="text-base font-extrabold tracking-tight leading-tight">Construlink</span>
              <span className="text-xs text-[var(--muted)] leading-tight">Caderno financeiro de obra</span>
            </span>
          </Link>
          <div className="flex items-center gap-2 flex-none">
            {configured ? (
              <Link
                className="inline-flex min-h-11 items-center justify-center rounded-xl border border-[var(--line-strong)] bg-[var(--surface)] px-4 text-sm font-semibold text-[var(--text)] transition-colors hover:bg-[var(--surface-soft)] active:scale-[0.98]"
                href="/entrar"
              >
                Entrar
              </Link>
            ) : null}
          </div>
        </div>
      </header>

      <main className="flex-1">
        <section className="border-b border-[var(--line)] py-10 sm:py-16 lg:py-20">
          <div className="mx-auto grid max-w-6xl gap-8 px-4 sm:px-6 lg:grid-cols-[1.08fr_0.92fr] lg:items-center lg:gap-12">
            <div>
              <p className="text-sm font-semibold text-[var(--accent)]">
                Controle pessoal de construção e reforma
              </p>
              <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-[var(--text)] sm:text-5xl sm:leading-[1.08]">
                Saiba quanto sua obra já custou, direto do celular.
              </h1>
              <p className="mt-4 max-w-xl text-base text-[var(--muted)] leading-relaxed sm:text-lg">
                Registre cada gasto no canteiro em segundos — pela foto da nota ou por voz — e acompanhe o previsto e o realizado de cada etapa sem abrir planilha.
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                {configured ? (
                  <>
                    <Link
                      className="inline-flex min-h-12 items-center justify-center rounded-xl bg-[var(--action)] px-6 text-base font-semibold text-white !text-white shadow-sm transition-all duration-150 hover:bg-[var(--action-hover)] active:scale-[0.98] active:bg-[var(--action-active)]"
                      href="/entrar"
                    >
                      Acessar minha obra
                    </Link>
                    <a
                      className="inline-flex min-h-12 items-center justify-center rounded-xl border border-[var(--line-strong)] bg-[var(--surface)] px-5 text-base font-semibold text-[var(--text)] transition-colors hover:bg-[var(--surface-soft)] active:scale-[0.98]"
                      href="#pilares"
                    >
                      Como funciona
                    </a>
                  </>
                ) : (
                  <div className="rounded-xl border border-[var(--danger)] bg-[color-mix(in_srgb,var(--danger)_10%,var(--surface))] p-4 text-sm font-medium text-[var(--danger-text)]" role="alert">
                    Configuração do Supabase ausente ou inválida. Configure o arquivo .env.local conforme indicado na documentação.
                  </div>
                )}
              </div>
            </div>

            {/* Artefato real do domínio: demonstrativo vivo do caderno de obra */}
            <aside aria-label="Exemplo de resumo financeiro da obra" className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 sm:p-5 shadow-sm">
              <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--line)] pb-3.5">
                <div>
                  <p className="text-xs font-semibold text-[var(--muted)]">Reforma residencial · Em andamento</p>
                  <p className="text-base font-bold text-[var(--text)]">Casa Jardim Botânico</p>
                </div>
                <span className="ui-badge ui-badge-success">No orçamento</span>
              </div>

              <div className="mt-3.5 grid grid-cols-2 gap-3 rounded-xl bg-[var(--surface-soft)] p-3">
                <div>
                  <p className="text-xs text-[var(--muted)]">Gasto acumulado</p>
                  <p className="mt-0.5 text-lg font-extrabold tracking-tight tabular-nums text-[var(--text)] sm:text-xl">
                    R$ 84.320,00
                  </p>
                  <p className="text-xs text-[var(--muted)] tabular-nums">Pago R$ 79.800,00</p>
                </div>
                <div>
                  <p className="text-xs text-[var(--muted)]">Orçamento previsto</p>
                  <p className="mt-0.5 text-lg font-bold tracking-tight tabular-nums text-[var(--text)] sm:text-xl">
                    R$ 130.000,00
                  </p>
                  <p className="text-xs text-[var(--muted)] tabular-nums">65% utilizado</p>
                </div>
              </div>

              <div className="mt-4 grid gap-2.5">
                <p className="text-xs font-semibold text-[var(--muted)]">Últimos lançamentos no canteiro</p>
                <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--line)] px-3 py-2.5 text-sm">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span aria-hidden="true" className="grid h-8 w-8 flex-none place-items-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)]">
                      <Camera size={16} />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-[var(--text)]">40 sc Cimento CP-II</p>
                      <p className="truncate text-xs text-[var(--muted)]">Nota lida · Depósito São Jorge</p>
                    </div>
                  </div>
                  <span className="shrink-0 font-bold tabular-nums text-[var(--text)]">R$ 1.560,00</span>
                </div>

                <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--line)] px-3 py-2.5 text-sm">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span aria-hidden="true" className="grid h-8 w-8 flex-none place-items-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)]">
                      <Mic size={16} />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-[var(--text)]">Diária pedreiro e servente</p>
                      <p className="truncate text-xs text-[var(--muted)]">Lançado por voz · Mão de obra</p>
                    </div>
                  </div>
                  <span className="shrink-0 font-bold tabular-nums text-[var(--text)]">R$ 420,00</span>
                </div>
              </div>
            </aside>
          </div>
        </section>

        <section className="py-12 sm:py-16 lg:py-20" id="pilares">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="max-w-2xl">
              <h2 className="text-2xl font-bold tracking-tight text-[var(--text)] sm:text-3xl">
                Feito para lançar despesas no canteiro, com uma mão só
              </h2>
              <p className="mt-2 text-base text-[var(--muted)]">
                Sem menus contábeis complexos: você registra na hora em que paga ou combina o serviço.
              </p>
            </div>

            <dl className="mt-8 grid gap-6 border-t border-[var(--line)] pt-8 sm:grid-cols-3 sm:gap-8">
              <div className="grid content-start gap-2">
                <dt className="flex items-baseline gap-2 text-base font-bold text-[var(--text)]">
                  <span className="font-mono text-xs font-bold text-[var(--accent)] tabular-nums">01</span>
                  <span>Foto da nota ou voz</span>
                </dt>
                <dd className="m-0 text-sm text-[var(--muted)] leading-relaxed">
                  Fotografe o cupom ou fale &ldquo;350 reais de areia lavada&rdquo;. O Construlink preenche valor, data, categoria e fornecedor para você só conferir.
                </dd>
              </div>
              <div className="grid content-start gap-2 border-t border-[var(--line)] pt-6 sm:border-t-0 sm:pt-0">
                <dt className="flex items-baseline gap-2 text-base font-bold text-[var(--text)]">
                  <span className="font-mono text-xs font-bold text-[var(--accent)] tabular-nums">02</span>
                  <span>Orçamento por categoria</span>
                </dt>
                <dd className="m-0 text-sm text-[var(--muted)] leading-relaxed">
                  Defina o valor previsto para Materiais, Mão de obra, Acabamento e acompanhe em tempo real quanto já foi consumido e o que vence na semana.
                </dd>
              </div>
              <div className="grid content-start gap-2 border-t border-[var(--line)] pt-6 sm:border-t-0 sm:pt-0">
                <dt className="flex items-baseline gap-2 text-base font-bold text-[var(--text)]">
                  <span className="font-mono text-xs font-bold text-[var(--accent)] tabular-nums">03</span>
                  <span>Transparência sob controle</span>
                </dt>
                <dd className="m-0 text-sm text-[var(--muted)] leading-relaxed">
                  Convide quem só lança despesas no canteiro sem expor o orçamento total, ou gere um link de leitura limpa para a família e sócios.
                </dd>
              </div>
            </dl>
          </div>
        </section>
      </main>

      <footer className="border-t border-[var(--line)] bg-[var(--surface)] py-8">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 sm:px-6 sm:flex-row text-xs text-[var(--muted)]">
          <div className="flex items-center gap-2">
            <Image
              alt=""
              aria-hidden="true"
              className="h-6 w-6 flex-none rounded-md border border-[var(--line)] bg-white object-cover"
              height={24}
              src="/icons/icon-192.png"
              unoptimized
              width={24}
            />
            <span className="font-bold text-[var(--text)]">Construlink</span>
            <span>— Controle pessoal de obras</span>
          </div>
          <Link className="inline-flex min-h-11 items-center hover:text-[var(--text)]" href="/privacidade">
            Política de privacidade
          </Link>
        </div>
      </footer>
    </div>
  );
}

