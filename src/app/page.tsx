import { readPublicEnvironment } from "@/lib/environment";
import Image from "next/image";
import Link from "next/link";
import { formatBRL } from "@/lib/format";
import styles from "./landing.module.css";
import { VERSAO } from "@/lib/versao";
import { ArrowDown, ReceiptText, Scale, TrendingUp } from "lucide-react";

// Display-only examples, never persisted or used in financial domain calculations.
const categories = [
  { name: "Materiais", spent: 2400000, planned: 3000000 },
  { name: "Mão de obra", spent: 1664000, planned: 2600000 },
  { name: "Instalações", spent: 800000, planned: 1400000 },
];
const months = [
  { name: "Agosto", spent: 1800000 },
  { name: "Setembro", spent: 2200000 },
  { name: "Outubro", spent: 864000 },
];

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
    <div className={styles.landing}>
      <a className={styles.skipLink} href="#conteudo">Ir para o conteúdo</a>
      <header className={styles.header}>
        <div className={styles.headerInner}>
          <Link className={styles.brand} href="/">
            <Image
              alt=""
              aria-hidden="true"
              className={styles.brandIcon}
              height={32}
              loading="eager"
              src="/icons/logo-96.png"
              unoptimized
              width={32}
            />
            <span>Construlink<small>Controle de gastos da obra</small></span>
            <span className="sr-only">, início</span>
          </Link>
          {configured && <Link className={styles.quietLink} href="/entrar">Entrar</Link>}
        </div>
      </header>

      <main id="conteudo" className={styles.main} tabIndex={-1}>
        <section className={styles.hero} aria-labelledby="landing-title">
          <div className={styles.editorial}>
            <h1 id="landing-title">Controle os gastos da sua obra direto do canteiro</h1>
            <p className={styles.description}>Fotografe as notas fiscais no celular, acompanhe o previsto contra o realizado em tempo real e saiba exatamente quanto resta no orçamento — sem depender de planilhas complexas.</p>
            {configured ? (
              <div className={styles.actions}>
                <Link className={styles.primaryLink} href="/entrar">Acessar minha obra</Link>
                <Link className={styles.secondaryLink} href="/cadastrar">Criar minha conta</Link>
              </div>
            ) : (
              <div className={styles.notice} role="alert">
                <h2>Configuração do Supabase ausente ou inválida</h2>
                <p>O acesso à sua obra ainda não está disponível. Configure as variáveis públicas do Supabase para habilitar a autenticação.</p>
              </div>
            )}
            <a className={styles.howLink} href="#pilares">Ver como funciona <ArrowDown aria-hidden="true" size={14} className={styles.howArrow} /></a>
          </div>

          <figure className={styles.preview} aria-labelledby="example-caption">
            <figcaption id="example-caption" className={styles.caption}>
              <span>Exemplo de obra</span>
              <span>Dados fictícios para demonstração</span>
            </figcaption>
            <div className={styles.workHeading}>
              <p>Referência: outubro de 2026</p>
              <h2>Reforma da casa</h2>
            </div>
            <dl className={styles.summary}>
              <div className={styles.total}><dt>Custo total</dt><dd>{formatBRL(4864000)}</dd></div>
              <div><dt>Pago</dt><dd>{formatBRL(3864000)}</dd></div>
              <div><dt>Pendente</dt><dd>{formatBRL(1000000)}</dd></div>
              <div className={styles.currentMonth}><dt>Neste mês</dt><dd>{formatBRL(864000)}</dd></div>
            </dl>
            <div className={styles.budgetHeading}>
              <h3>Orçamento por categoria</h3>
              <p>Gasto em relação ao planejado</p>
            </div>
            <ul className={styles.categories}>
              {categories.map(({ name, spent, planned }) => (
                <li key={name}>
                  <div className={styles.categoryLabel}>
                    <h4>{name}</h4>
                    <p>{formatBRL(spent)} de {formatBRL(planned)}</p>
                  </div>
                  <meter min={0} max={planned} value={spent} aria-label={name + ": gasto em relação ao planejado"}>
                    {formatBRL(spent)} de {formatBRL(planned)}
                  </meter>
                </li>
              ))}
            </ul>
            <div className={styles.monthly}>
              <div className={styles.monthBars} aria-hidden="true">
                <span style={{ height: "81.82%" }} />
                <span style={{ height: "100%" }} />
                <span style={{ height: "39.27%" }} />
              </div>
              <table>
                <caption>Gastos por mês · 2026</caption>
                <tbody>{months.map(({ name, spent }) => (
                  <tr key={name}><th scope="row">{name}</th><td>{formatBRL(spent)}</td></tr>
                ))}</tbody>
              </table>
            </div>
            <p className={styles.previewNote}>Neste exemplo, as categorias somam o custo total. Pago e pendente mostram a situação dos pagamentos, não o saldo do orçamento.</p>
          </figure>
        </section>

        <section id="pilares" className={styles.process} aria-labelledby="process-title">
          <div className={styles.processIntro}>
            <h2 id="process-title">Projetado para a realidade do canteiro de obras</h2>
            <p className={styles.processSubtitle}>Sem burocracia de ERP corporativo e sem a fragilidade de uma planilha no celular</p>
          </div>
          <ol className={styles.steps}>
            <li>
              <span className={styles.stepNum} aria-hidden="true">
                <ReceiptText size={18} />
              </span>
              <div>
                <h3>Foto da nota na hora da compra</h3>
                <p>Tire a foto no balcão do depósito. Os dados do recibo são preenchidos na hora e o comprovante original fica anexado à despesa para sempre.</p>
              </div>
            </li>
            <li>
              <span className={styles.stepNum} aria-hidden="true">
                <Scale size={18} />
              </span>
              <div>
                <h3>Materiais e mão de obra separados sem complicação</h3>
                <p>Organize o que vai para pedreiro, eletricista ou materiais básicos. Cada valor alimenta sua categoria automaticamente sem fórmulas manuais.</p>
              </div>
            </li>
            <li>
              <span className={styles.stepNum} aria-hidden="true">
                <TrendingUp size={18} />
              </span>
              <div>
                <h3>Visão em tempo real do previsto contra o pago</h3>
                <p>Compare o orçamento planejado com o gasto real em cada fase da obra e veja o que já foi quitado e o que ainda vai vencer.</p>
              </div>
            </li>
          </ol>
        </section>
      </main>

      <footer className={styles.footer}>
        <p>Construlink · Controle pessoal de gastos da obra · <span className="font-mono tabular-nums">v{VERSAO}</span></p>
        <Link className={styles.quietLink} href="/privacidade">Política de privacidade</Link>
      </footer>
    </div>
  );
}
