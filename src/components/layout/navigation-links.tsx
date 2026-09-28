"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { House, Plus, Settings2 } from "lucide-react";

export type NavigationWork = { id: string; name: string };

export function NavigationLinks({
  works,
  onNavigate,
}: {
  works: NavigationWork[];
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const isWorkPage = pathname === "/obras" || (pathname !== "/obras/nova" && /^\/obras\/[^/]+$/.test(pathname));

  return (
    <nav aria-label="Navegação principal" className="app-navigation">
      <p className="app-navigation-label">Espaço pessoal</p>
      <Link
        aria-current={isWorkPage ? "page" : undefined}
        className="app-navigation-link"
        href="/obras"
        onClick={onNavigate}
      >
        <House aria-hidden="true" size={18} />
        <span>Obras</span>
      </Link>
      <Link
        aria-current={pathname === "/obras/nova" ? "page" : undefined}
        className="app-navigation-link"
        href="/obras/nova"
        onClick={onNavigate}
      >
        <Plus aria-hidden="true" size={18} />
        <span>Nova obra</span>
      </Link>
      {works.length > 0 ? (
        <div className="app-work-links">
          <p className="app-navigation-label">Suas obras</p>
          {works.map((work) => {
            const href = `/obras/${work.id}`;
            return (
              <Link
                aria-current={pathname === href ? "page" : undefined}
                className="app-navigation-link app-work-link"
                href={href}
                key={work.id}
                onClick={onNavigate}
                title={work.name}
              >
                <span aria-hidden="true" className="app-work-indicator" />
                <span className="app-work-name">{work.name}</span>
              </Link>
            );
          })}
        </div>
      ) : null}
      <Link
        aria-current={pathname.startsWith("/configuracoes") ? "page" : undefined}
        className="app-navigation-link"
        href="/configuracoes"
        onClick={onNavigate}
      >
        <Settings2 aria-hidden="true" size={18} />
        <span>Configurações</span>
      </Link>
    </nav>
  );
}
