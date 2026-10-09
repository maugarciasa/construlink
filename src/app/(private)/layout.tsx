import Link from "next/link";
import { redirect } from "next/navigation";
import { House } from "lucide-react";
import { LogoutButton } from "@/modules/auth/logout-button";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { MobileNavigation } from "@/components/layout/mobile-navigation";
import { MobileBottomBar } from "@/components/layout/mobile-bottom-bar";
import { NavigationLinks, type NavigationWork } from "@/components/layout/navigation-links";
import { DraftUserProvider } from "@/modules/expenses/draft-user";
import { DraftSync } from "@/modules/expenses/draft-sync";
import { ThemeSwitch } from "@/components/layout/theme-switch";

export const dynamic = "force-dynamic";

export default async function PrivateLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const supabase = await createSupabaseServerClient();
  // Both at once: without a session RLS returns no works, and the redirect below still runs first.
  const [{ data: { user }, error }, { data: sourceWorks }, { data: memberships }] = await Promise.all([
    supabase.auth.getUser(),
    supabase.from("works").select("id, name, status, owner_id").order("created_at", { ascending: false }),
    // RLS também mostra ao dono os membros das obras dele: filtro pelo meu user_id abaixo
    supabase.from("work_members").select("work_id, role, user_id"),
  ]);
  if (error || !user) redirect("/entrar");
  const works: NavigationWork[] = (sourceWorks ?? []).filter((w) => w.status !== "archived").map(({ id, name }) => ({ id, name }));
  // obras de convite: lançador lança despesa e não vê o resto; acompanhante só lê
  const launcherWorkIds = (memberships ?? []).filter((m) => m.user_id === user.id && m.role === "launcher").map((m) => m.work_id);
  const readOnlyWorkIds = (sourceWorks ?? []).filter((w) => w.owner_id !== user.id && !launcherWorkIds.includes(w.id)).map((w) => w.id);

  return (
    <DraftUserProvider userId={user.id}>
    <div className="app-shell">
      <a className="skip-link" href="#main-content">Ir para conteúdo</a>
      <aside aria-label="Navegação da área pessoal" className="app-sidebar">
        <Link aria-label="Construlink, início" className="app-brand" href="/obras">
          <span aria-hidden="true" className="app-brand-mark"><House size={19} strokeWidth={2.2} /></span>
          <span>
            <span className="app-brand-name">Construlink</span>
            <span className="app-brand-caption">Acompanhamento pessoal</span>
          </span>
        </Link>
        <NavigationLinks launcherWorkIds={launcherWorkIds} readOnlyWorkIds={readOnlyWorkIds} works={works} />
        <div className="app-sidebar-footer">
          <Link className="app-sidebar-user" href="/conta" title={user.email ?? undefined}>{user.email ?? "Minha conta"}</Link>
          <LogoutButton />
        </div>
      </aside>

      <div className="app-layout-main">
        <header className="app-header">
          <div className="app-header-leading">
            <Link aria-label="Construlink, início" className="app-brand mobile-brand" href="/obras">
              <span aria-hidden="true" className="app-brand-mark"><House size={18} strokeWidth={2.2} /></span>
              <span className="app-brand-name">Construlink</span>
            </Link>
            <span className="app-header-context">Acompanhamento da construção</span>
          </div>
          <div className="app-header-actions">
            <Link className="app-user-email" href="/conta" title={user.email ?? undefined}>{user.email ?? "Minha conta"}</Link>
            <ThemeSwitch />
            <div className="desktop-logout"><LogoutButton /></div>
          </div>
        </header>
        <DraftSync />
        <main className="app-content" id="main-content" tabIndex={-1}>
          {children}
        </main>
        <MobileBottomBar launcherWorkIds={launcherWorkIds} readOnlyWorkIds={readOnlyWorkIds} works={works} />
        <MobileNavigation launcherWorkIds={launcherWorkIds} readOnlyWorkIds={readOnlyWorkIds} works={works} />
      </div>
    </div>
    </DraftUserProvider>
  );
}
