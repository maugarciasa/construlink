import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CircleUserRound } from "lucide-react";
import { LogoutButton } from "@/modules/auth/logout-button";
import { getAuthClaims } from "@/lib/supabase/server";
import { MobileNavigation } from "@/components/layout/mobile-navigation";
import { MobileBottomBar } from "@/components/layout/mobile-bottom-bar";
import { NavigationLinks, type NavigationWork } from "@/components/layout/navigation-links";
import { DraftUserProvider } from "@/modules/expenses/draft-user";
import { DraftSync } from "@/modules/expenses/draft-sync";
import { NoticeRegion } from "@/modules/shared/notice";
import { ThemeSwitch } from "@/components/layout/theme-switch";
import { loadWorkList } from "@/modules/works/queries";
import { VERSAO } from "@/lib/versao";

export const dynamic = "force-dynamic";

export default async function PrivateLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  // Ambos em paralelo: getAuthClaims reutiliza a verificação do request sem chamada extra ao Auth HTTP.
  const [{ data: claimsData, error }, { works: { data: sourceWorks }, memberships: { data: memberships } }] = await Promise.all([
    getAuthClaims(),
    loadWorkList(),
  ]);
  const userId = claimsData?.claims.sub;
  if (error || !userId) redirect("/entrar");
  const userEmail = typeof claimsData?.claims.email === "string" ? claimsData.claims.email : undefined;
  const works: NavigationWork[] = (sourceWorks ?? []).filter((w) => w.status !== "archived").map(({ id, name }) => ({ id, name }));
  // obras de convite: lançador lança despesa e não vê o resto; acompanhante só lê
  const launcherWorkIds = (memberships ?? []).filter((m) => m.user_id === userId && m.role === "launcher").map((m) => m.work_id);
  const readOnlyWorkIds = (sourceWorks ?? []).filter((w) => w.owner_id !== userId && !launcherWorkIds.includes(w.id)).map((w) => w.id);
  const archivedWorkIds = (sourceWorks ?? []).filter((w) => w.status === "archived").map((w) => w.id);

  return (
    <DraftUserProvider userId={userId}>
    <div className="app-shell">
      <a className="skip-link" href="#main-content">Ir para conteúdo</a>
      <aside aria-label="Navegação da área pessoal" className="app-sidebar">
        <Link className="app-brand" href="/obras">
          <Image alt="" aria-hidden="true" className="app-brand-mark" height={40} loading="eager" src="/icons/logo-96.png" unoptimized width={40} />
          <span>
            <span className="app-brand-name">Construlink</span>
            <span className="app-brand-caption">Acompanhamento pessoal</span>
          </span>
          <span className="sr-only">, início</span>
        </Link>
        <NavigationLinks launcherWorkIds={launcherWorkIds} readOnlyWorkIds={readOnlyWorkIds} works={works} />
        <div className="app-sidebar-footer">
          <div className="flex items-center justify-between gap-1 w-full min-w-0">
            <Link className="app-sidebar-user" href="/conta" title={userEmail}>{userEmail ?? "Minha conta"}</Link>
            <span className="font-mono text-[10px] tabular-nums text-[var(--muted)] shrink-0">v{VERSAO}</span>
          </div>
          <LogoutButton />
        </div>
      </aside>

      <div className="app-layout-main">
        <header className="app-header">
          <div className="app-header-leading">
            <Link aria-label="Construlink, início" className="app-brand mobile-brand" href="/obras">
              <Image alt="" aria-hidden="true" className="app-brand-mark" height={32} loading="eager" src="/icons/logo-96.png" unoptimized width={32} />
              <span className="app-brand-name">Construlink</span>
            </Link>
            <span className="app-header-context">Acompanhamento da construção</span>
          </div>
          <div className="app-header-actions">
            <Link className="app-user-email" href="/conta" title={userEmail}>{userEmail ?? "Minha conta"}</Link>
            <ThemeSwitch />
            <Link aria-label="Minha conta" className="app-header-account" href="/conta">
              <CircleUserRound aria-hidden="true" size={20} />
            </Link>
          </div>
        </header>
        <DraftSync />
        <main className="app-content" id="main-content" tabIndex={-1}>
          {children}
        </main>
        <NoticeRegion />
        <footer className="app-footer">
          <span>Construlink · v{VERSAO}</span>
          <Link className="app-footer-link" href="/privacidade">Privacidade</Link>
        </footer>
        <MobileBottomBar archivedWorkIds={archivedWorkIds} launcherWorkIds={launcherWorkIds} readOnlyWorkIds={readOnlyWorkIds} works={works} />
        <MobileNavigation launcherWorkIds={launcherWorkIds} readOnlyWorkIds={readOnlyWorkIds} works={works} />
      </div>
    </div>
    </DraftUserProvider>
  );
}
