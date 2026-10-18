import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export const metadata = { title: "Política de privacidade" };

const CONTACT = "mauriliogarciasa@gmail.com";

export default function PrivacyPage() {
  return (
    <main className="mx-auto grid max-w-2xl gap-4 px-4 py-6 text-[var(--text)] sm:px-6 sm:py-8">
      <Link className="inline-flex min-h-11 w-fit items-center gap-1 text-sm font-semibold text-[var(--muted)] hover:text-[var(--text)]" href="/">
        <ArrowLeft aria-hidden="true" size={14} />
        Voltar para a página inicial
      </Link>
      <h1 className="text-3xl font-extrabold tracking-tight">Política de privacidade</h1>
      <p className="text-sm text-[var(--muted)]">Atualizada em 9 de outubro de 2026.</p>

      <section className="grid gap-2">
        <h2 className="text-lg font-bold">Quais dados guardamos</h2>
        <p>Seu e-mail e sua senha (guardada pelo serviço de login, nunca em texto). As obras, categorias, despesas, orçamentos, profissionais e convites que você cadastra. As fotos de notas que você envia. O áudio gravado em &quot;Gravar áudio&quot; é transcrito e não fica guardado.</p>
      </section>

      <section className="grid gap-2">
        <h2 className="text-lg font-bold">Para que usamos</h2>
        <p>Só para você controlar os gastos da sua obra e, se quiser, mostrar uma obra em modo só leitura a quem você convidar. Não vendemos nem compartilhamos seus dados para publicidade.</p>
      </section>

      <section className="grid gap-2">
        <h2 className="text-lg font-bold">Quem processa os dados</h2>
        <ul className="list-disc grid gap-1 pl-5">
          <li>Supabase: banco de dados, login e armazenamento das fotos.</li>
          <li>OpenAI ou OpenRouter: só quando você usa &quot;Ler nota&quot; ou &quot;Gravar áudio&quot;. A foto ou o áudio vai para o provedor para ser lido.</li>
          <li>Servidor que hospeda o site.</li>
        </ul>
      </section>

      <section className="grid gap-2">
        <h2 className="text-lg font-bold">Cookies</h2>
        <p>Só os cookies de sessão do login. Sem analytics e sem anúncios.</p>
      </section>

      <section className="grid gap-2">
        <h2 className="text-lg font-bold">Por quanto tempo</h2>
        <p>Enquanto sua conta existir. Ao excluir a conta, tudo é apagado na hora. Cópias de segurança feitas antes da exclusão podem conter seus dados até serem descartadas.</p>
      </section>

      <section className="grid gap-2">
        <h2 className="text-lg font-bold">Seus direitos</h2>
        <p>Pela Lei Geral de Proteção de Dados (LGPD), você pode acessar, corrigir, exportar e excluir seus dados. Em &quot;Minha conta&quot; você baixa seus dados e exclui a conta. Para os demais pedidos, escreva para o contato abaixo.</p>
      </section>

      <section className="grid gap-2">
        <h2 className="text-lg font-bold">Contato</h2>
        <p><a className="font-semibold text-[var(--accent)] hover:underline" href={`mailto:${CONTACT}`}>{CONTACT}</a></p>
      </section>
    </main>
  );
}
