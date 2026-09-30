"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  ArrowLeft,
  BarChart3,
  Calculator,
  Database,
  FileText,
  HardHat,
  House,
  Landmark,
  LayoutDashboard,
  Plus,
  Receipt,
  Settings,
  Settings2,
  ShoppingBag,
} from "lucide-react";

export type NavigationWork = { id: string; name: string };

export function NavigationLinks({
  works,
  onNavigate,
}: {
  works: NavigationWork[];
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const match = pathname.match(/^\/obras\/([^/]+)/);
  const activeWorkId = match && match[1] !== "nova" ? match[1] : null;
  const activeWork = activeWorkId ? works.find((w) => w.id === activeWorkId) : null;

  if (activeWorkId) {
    return (
      <nav aria-label="Navegação da obra" className="app-navigation">
        <div className="app-obra-context">
          <Link className="app-back-link" href="/obras" onClick={onNavigate}>
            <ArrowLeft aria-hidden="true" size={14} />
            <span>Todas as obras</span>
          </Link>
          <div className="app-active-obra-card">
            <span className="app-active-obra-tag">Obra ativa</span>
            <span className="app-active-obra-name" title={activeWork?.name ?? "Obra"}>
              {activeWork?.name ?? "Obra em gestão"}
            </span>
          </div>
        </div>

        <div className="app-nav-group">
          <p className="app-navigation-label">Gestão da Obra</p>
          <Link
            aria-current={pathname === `/obras/${activeWorkId}` ? "page" : undefined}
            className="app-navigation-link"
            href={`/obras/${activeWorkId}`}
            onClick={onNavigate}
          >
            <LayoutDashboard aria-hidden="true" size={18} />
            <span>Visão Geral</span>
          </Link>
          <Link
            aria-current={pathname.startsWith(`/obras/${activeWorkId}/evolucao`) ? "page" : undefined}
            className="app-navigation-link"
            href={`/obras/${activeWorkId}/evolucao`}
            onClick={onNavigate}
          >
            <Activity aria-hidden="true" size={18} />
            <span>Evolução</span>
          </Link>
        </div>

        <div className="app-nav-group">
          <p className="app-navigation-label">Finanças</p>
          <Link
            aria-current={pathname.startsWith(`/obras/${activeWorkId}/financeiro`) ? "page" : undefined}
            className="app-navigation-link"
            href={`/obras/${activeWorkId}/financeiro`}
            onClick={onNavigate}
          >
            <Landmark aria-hidden="true" size={18} />
            <span>Financeiro</span>
          </Link>
          <Link
            aria-current={pathname.startsWith(`/obras/${activeWorkId}/orcamento`) ? "page" : undefined}
            className="app-navigation-link"
            href={`/obras/${activeWorkId}/orcamento`}
            onClick={onNavigate}
          >
            <Calculator aria-hidden="true" size={18} />
            <span>Orçamento</span>
          </Link>
          <Link
            aria-current={pathname.startsWith(`/obras/${activeWorkId}/compras`) ? "page" : undefined}
            className="app-navigation-link"
            href={`/obras/${activeWorkId}/compras`}
            onClick={onNavigate}
          >
            <ShoppingBag aria-hidden="true" size={18} />
            <span>Compras</span>
          </Link>
        </div>

        <div className="app-nav-group">
          <p className="app-navigation-label">Execução & Controle</p>
          <Link
            aria-current={pathname.startsWith(`/obras/${activeWorkId}/profissionais`) ? "page" : undefined}
            className="app-navigation-link"
            href={`/obras/${activeWorkId}/profissionais`}
            onClick={onNavigate}
          >
            <HardHat aria-hidden="true" size={18} />
            <span>Profissionais</span>
          </Link>
          <Link
            aria-current={pathname.startsWith(`/obras/${activeWorkId}/documentos`) ? "page" : undefined}
            className="app-navigation-link"
            href={`/obras/${activeWorkId}/documentos`}
            onClick={onNavigate}
          >
            <FileText aria-hidden="true" size={18} />
            <span>Documentos</span>
          </Link>
          <Link
            aria-current={pathname.startsWith(`/obras/${activeWorkId}/comprovantes`) ? "page" : undefined}
            className="app-navigation-link"
            href={`/obras/${activeWorkId}/comprovantes`}
            onClick={onNavigate}
          >
            <Receipt aria-hidden="true" size={18} />
            <span>Comprovantes</span>
          </Link>
          <Link
            aria-current={pathname.startsWith(`/obras/${activeWorkId}/referencias`) ? "page" : undefined}
            className="app-navigation-link"
            href={`/obras/${activeWorkId}/referencias`}
            onClick={onNavigate}
          >
            <Database aria-hidden="true" size={18} />
            <span>Referências</span>
          </Link>
          <Link
            aria-current={pathname.startsWith(`/obras/${activeWorkId}/relatorios`) ? "page" : undefined}
            className="app-navigation-link"
            href={`/obras/${activeWorkId}/relatorios`}
            onClick={onNavigate}
          >
            <BarChart3 aria-hidden="true" size={18} />
            <span>Relatórios</span>
          </Link>
        </div>

        <div className="app-nav-group">
          <p className="app-navigation-label">Ajustes</p>
          <Link
            aria-current={pathname.startsWith("/configuracoes") ? "page" : undefined}
            className="app-navigation-link"
            href={`/configuracoes?workId=${activeWorkId}`}
            onClick={onNavigate}
          >
            <Settings aria-hidden="true" size={18} />
            <span>Configurar Obra</span>
          </Link>
        </div>
      </nav>
    );
  }

  const isWorkPage = pathname === "/obras" || (pathname !== "/obras/nova" && /^\/obras\/[^/]+$/.test(pathname));

  return (
    <nav aria-label="Navegação principal" className="app-navigation">
      <div className="app-nav-group">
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
      </div>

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

      <div className="app-nav-group mt-2">
        <p className="app-navigation-label">Sistema</p>
        <Link
          aria-current={pathname.startsWith("/configuracoes") ? "page" : undefined}
          className="app-navigation-link"
          href="/configuracoes"
          onClick={onNavigate}
        >
          <Settings2 aria-hidden="true" size={18} />
          <span>Configurações</span>
        </Link>
      </div>
    </nav>
  );
}
