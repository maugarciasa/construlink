import Link from "next/link";
import { ArrowLeft, House, LockKeyhole } from "lucide-react";
import { AuthCard } from "@/modules/auth/auth-card";
import { Card } from "@/components/ui";

export const metadata = { title: "Criar conta" };

export default function RegisterPage() {
  return (
    <main className="min-h-dvh flex flex-col justify-center bg-[radial-gradient(ellipse_at_top,_color-mix(in_srgb,var(--accent-soft)_70%,transparent)_0%,_var(--canvas)_60%)] px-4 py-12 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-md">
        <div className="flex flex-col items-center text-center">
          <Link
            aria-label="Construlink início"
            className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[var(--action)] to-[var(--brand-navy)] text-white shadow-md transition hover:scale-105"
            href="/"
          >
            <House size={24} strokeWidth={2.2} />
          </Link>
          <span className="mt-3 text-xs font-extrabold uppercase tracking-widest text-[var(--accent)]">Construlink</span>
          <h1 className="mt-2 text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--text)]">
            Crie sua conta no Construlink
          </h1>
          <p className="mt-2 text-sm text-[var(--muted)]">
            Acompanhe o orçamento, pagamentos e evolução da sua construção.
          </p>
        </div>

        <div className="mt-8">
          <Card className="p-6 sm:p-8 shadow-md border-[var(--line)]">
            <div className="mb-4 flex items-center gap-2 text-xs font-semibold text-[var(--muted)]">
              <LockKeyhole size={14} className="text-[var(--accent)]" />
              <span>Acesso seguro com criptografia</span>
            </div>
            <AuthCard initialTab="signup" />
          </Card>

          <p className="mt-6 text-center text-xs text-[var(--muted)]">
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
