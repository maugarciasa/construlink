import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, LockKeyhole } from "lucide-react";
import { AuthCard } from "@/modules/auth/auth-card";
import { Card } from "@/components/ui";
import { safeNextPath } from "@/lib/safe-next-path";

// Só para validar o caminho relativo; não é usada para montar URL.
const PATH_BASE = "http://construlink.invalid";

export const metadata = { title: "Entrar" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams?: Promise<{ recuperacao?: string; senha?: string; conta?: string; next?: string | string[] }>;
}) {
  const params = await searchParams;
  const isRecoveryExpired = params?.recuperacao === "expirada";
  const isPasswordUpdated = params?.senha === "atualizada";
  const isAccountDeleted = params?.conta === "excluida";
  const next = typeof params?.next === "string" && params.next ? safeNextPath(params.next, PATH_BASE) : undefined;
  const isInvite = next?.startsWith("/convite/") ?? false;

  return (
    <main className="min-h-dvh flex flex-col justify-center bg-[radial-gradient(ellipse_at_top,_color-mix(in_srgb,var(--accent-soft)_70%,transparent)_0%,_var(--canvas)_60%)] px-4 py-6 sm:py-8 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-md">
        <div className="flex flex-col items-center text-center">
          <Link
            aria-label="Construlink início"
            className="flex h-12 w-12 items-center justify-center overflow-hidden rounded-2xl border border-[var(--line)] bg-white shadow-md transition hover:scale-105"
            href="/"
          >
            <Image
              alt=""
              aria-hidden="true"
              className="h-full w-full object-cover"
              height={48}
              loading="eager"
              src="/icons/logo-96.png"
              unoptimized
              width={48}
            />
          </Link>
          <span className="mt-2 text-xs font-extrabold uppercase tracking-widest text-[var(--accent)]">Construlink</span>
          <h1 className="mt-1 text-xl sm:text-2xl font-extrabold tracking-tight text-[var(--text)]">
            Acesse sua área de obra
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-[var(--muted)]">
            Entre para acompanhar o orçamento, pagamentos e evolução.
          </p>
        </div>

        <div className="mt-5">
          <Card className="p-5 sm:p-6 shadow-md border-[var(--line)]">
            <div className="mb-3 flex items-center gap-2 text-xs sm:text-sm font-semibold text-[var(--muted)]">
              <LockKeyhole size={14} className="text-[var(--accent)]" />
              <span>Acesso seguro com criptografia</span>
            </div>
            {isRecoveryExpired ? (
              <div
                className="mb-4 rounded-xl border border-[color-mix(in_srgb,var(--danger)_30%,transparent)] bg-[color-mix(in_srgb,var(--danger)_10%,var(--surface))] p-3.5 text-sm font-medium text-[var(--danger-text)]"
                role="alert"
              >
                O link de recuperação de senha expirou ou é inválido. Solicite um novo link de recuperação.
              </div>
            ) : null}
            {isPasswordUpdated ? (
              <div
                className="mb-4 rounded-xl border border-[color-mix(in_srgb,var(--success)_30%,transparent)] bg-[color-mix(in_srgb,var(--success)_10%,var(--surface))] p-3.5 text-sm font-medium text-[var(--success-text)]"
                role="status"
              >
                Senha atualizada com sucesso! Acesse sua conta com a nova senha.
              </div>
            ) : null}
            {isAccountDeleted ? (
              <div
                className="mb-4 rounded-xl border border-[color-mix(in_srgb,var(--success)_30%,transparent)] bg-[color-mix(in_srgb,var(--success)_10%,var(--surface))] p-3.5 text-sm font-medium text-[var(--success-text)]"
                role="status"
              >
                Sua conta foi excluída.
              </div>
            ) : null}
            {isInvite ? (
              <div className="mb-4 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3.5 text-sm font-medium" role="status">
                Você recebeu um convite para ver uma obra. Entre com sua conta para aceitar. Sem conta? Crie uma em &quot;Criar conta&quot;, se o cadastro estiver aberto; se não estiver, peça acesso a quem administra o Construlink.
              </div>
            ) : null}
            <AuthCard initialTab="login" next={next} />
          </Card>

          <p className="mt-6 text-center text-sm text-[var(--muted)]">
            <Link
              className="inline-flex min-h-11 items-center gap-1 font-semibold text-[var(--muted)] hover:text-[var(--text)] transition"
              href="/"
            >
              <ArrowLeft size={14} />
              Voltar para a página inicial
            </Link>
          </p>
        </div>
      </div>
    </main>
  );
}
