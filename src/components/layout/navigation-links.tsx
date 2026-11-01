"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeft, Bell, BookOpen, Boxes, Calculator, CalendarRange, FileDown, FolderOpen, Images, LayoutDashboard, Receipt, Ruler, Scale, Sparkles, Tags, House, HardHat } from "lucide-react";
import { linkAllowed } from "./work-links";

export type NavigationWork = { id: string; name: string };

export function NavigationLinks({
  works,
  readOnlyWorkIds = [],
  launcherWorkIds = [],
  onNavigate,
  moreOnly = false,
}: {
  works: NavigationWork[];
  /** Obras onde sou só acompanhante. */
  readOnlyWorkIds?: string[];
  /** Obras onde sou lançador: só Resumo, Despesas e Diário. */
  launcherWorkIds?: string[];
  onNavigate?: () => void;
  moreOnly?: boolean;
}) {
  const pathname = usePathname();
  const match = pathname.match(/^\/obras\/([^/]+)/);
  const activeWorkId = match ? match[1] : null;
  const activeWork = activeWorkId ? works.find((w) => w.id === activeWorkId) : null;

  if (activeWorkId) {
    const base = `/obras/${activeWorkId}`;
    const links = [
      { href: base, label: "Resumo", icon: LayoutDashboard, active: pathname === base },
      { href: `${base}/despesas`, label: "Despesas", icon: Receipt, active: pathname.startsWith(`${base}/despesas`) },
      { href: `${base}/orcamento`, label: "Orçamento", icon: Calculator, active: pathname.startsWith(`${base}/orcamento`) },
      { href: `${base}/profissionais`, label: "Profissionais", icon: HardHat, active: pathname.startsWith(`${base}/profissionais`) },
      { href: `${base}/diario`, label: "Diário", icon: BookOpen, active: pathname.startsWith(`${base}/diario`) },
      { href: `${base}/cronograma`, label: "Cronograma", icon: CalendarRange, active: pathname.startsWith(`${base}/cronograma`) },
      { href: `${base}/medicao`, label: "Medição", icon: Ruler, active: pathname.startsWith(`${base}/medicao`) },
      { href: `${base}/documentos`, label: "Documentos", icon: FolderOpen, active: pathname.startsWith(`${base}/documentos`) },
      { href: `${base}/cotacoes`, label: "Cotações", icon: Scale, active: pathname.startsWith(`${base}/cotacoes`) },
      { href: `${base}/estoque`, label: "Estoque", icon: Boxes, active: pathname.startsWith(`${base}/estoque`) },
      { href: `${base}/notas`, label: "Notas", icon: Images, active: pathname.startsWith(`${base}/notas`) },
      { href: `${base}/relatorios`, label: "Relatórios", icon: FileDown, active: pathname.startsWith(`${base}/relatorios`) },
      { href: `${base}/assistente`, label: "Assistente", icon: Sparkles, active: pathname.startsWith(`${base}/assistente`) },
      { href: `${base}/categorias`, label: "Categorias", icon: Tags, active: pathname.startsWith(`${base}/categorias`) },
    ].filter((link) => linkAllowed(link.label, launcherWorkIds.includes(activeWorkId) ? "launcher" : readOnlyWorkIds.includes(activeWorkId) ? "viewer" : "owner"));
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
              {activeWork?.name ?? "Obra"}
            </span>
          </div>
        </div>
        {[
          { title: "Finanças", labels: ["Resumo", "Despesas", "Orçamento", "Relatórios", "Assistente", "Categorias"] },
          { title: "Acompanhamento", labels: ["Profissionais", "Diário", "Cronograma", "Medição", "Estoque"] },
          { title: "Documentos e compras", labels: ["Documentos", "Cotações", "Notas"] },
        ].map(({ title, labels }) => {
          const group = links.filter((link) => labels.includes(link.label) && (!moreOnly || !["Resumo", "Despesas", "Orçamento"].includes(link.label)));
          if (!group.length) return null;
          return (
            <div aria-label={title} className="app-nav-group" key={title} role="group">
              <p className="app-nav-group-title">{title}</p>
              {group.map(({ href, label, icon: Icon, active }) => (
                <Link aria-current={active ? "page" : undefined} className="app-navigation-link" href={href} key={href} onClick={onNavigate}>
                  <Icon aria-hidden="true" size={18} />
                  <span>{label}</span>
                </Link>
              ))}
            </div>
          );
        })}
      </nav>
    );
  }

  return (
    <nav aria-label="Navegação principal" className="app-navigation">
      <div className="app-nav-group">
        <Link aria-current={pathname === "/obras" ? "page" : undefined} className="app-navigation-link" href="/obras" onClick={onNavigate}>
          <House aria-hidden="true" size={18} />
          <span>Obras</span>
        </Link>
        <Link aria-current={pathname === "/avisos" ? "page" : undefined} className="app-navigation-link" href="/avisos" onClick={onNavigate}>
          <Bell aria-hidden="true" size={18} />
          <span>Avisos</span>
        </Link>
      </div>
      {works.length > 0 ? (
        <div className="app-work-links">
          <p className="app-navigation-label">Suas obras</p>
          {works.map((work) => (
            <Link className="app-navigation-link app-work-link" href={`/obras/${work.id}`} key={work.id} onClick={onNavigate} title={work.name}>
              <span aria-hidden="true" className="app-work-indicator" />
              <span className="app-work-name">{work.name}</span>
            </Link>
          ))}
        </div>
      ) : null}
    </nav>
  );
}
