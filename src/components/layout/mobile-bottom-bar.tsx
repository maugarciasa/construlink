"use client";

import { useEffect, useState } from "react";
import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { Calculator, House, LayoutDashboard, Menu, Plus, Receipt } from "lucide-react";
import { triggerHaptic } from "@/lib/haptics";
import type { NavigationWork } from "./navigation-links";

/** Filete no topo do item enquanto a rede carrega a próxima tela: feedback imediato, sem mexer no layout. */
function PendingHint() {
  const { pending } = useLinkStatus();
  return <span aria-hidden className={`mobile-bottom-pending${pending ? " is-pending" : ""}`} />;
}

export interface MobileBottomBarProps {
  works?: NavigationWork[];
  /** Obras compartilhadas comigo: sem atalho de "Nova despesa". */
  readOnlyWorkIds?: string[];
  /** Obras onde lanço despesas: "Nova despesa" sim, Orçamento não. */
  launcherWorkIds?: string[];
  /** Obras arquivadas: sem atalho de "Nova despesa". */
  archivedWorkIds?: string[];
  onOpenMore?: () => void;
}

export function MobileBottomBar({ onOpenMore, readOnlyWorkIds = [], launcherWorkIds = [], archivedWorkIds = [] }: MobileBottomBarProps) {
  const pathname = usePathname();
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);

  useEffect(() => {
    const dialog = document.querySelector<HTMLDialogElement>("#mobile-navigation-dialog");
    if (!dialog) return;
    const updateState = () => setIsDrawerOpen(dialog.open);
    const observer = new MutationObserver(updateState);
    observer.observe(dialog, { attributes: true, attributeFilter: ["open"] });
    return () => observer.disconnect();
  }, []);

  const match = pathname.match(/^\/obras\/([^/]+)/);
  const activeWorkId = match ? match[1] : null;

  function handleOpenMore(event: React.MouseEvent<HTMLButtonElement>) {
    triggerHaptic("selection");
    if (onOpenMore) {
      onOpenMore();
      return;
    }
    window.dispatchEvent(new CustomEvent("open-mobile-drawer", { detail: { trigger: event.currentTarget } }));
  }

  const moreButton = (
    <button
      aria-controls={isDrawerOpen ? "mobile-navigation-dialog" : undefined}
      aria-expanded={isDrawerOpen}
      aria-haspopup="dialog"
      aria-label={activeWorkId ? "Mais seções da obra" : "Mais opções de navegação"}
      className="mobile-bottom-item mobile-bottom-button"
      onClick={handleOpenMore}
      type="button"
    >
      <Menu aria-hidden="true" size={20} />
      <span className="mobile-bottom-label">Mais</span>
    </button>
  );

  if (activeWorkId) {
    const base = `/obras/${activeWorkId}`;
    const isSummary = pathname === base;
    const isExpenses = pathname.startsWith(`${base}/despesas`) && !pathname.startsWith(`${base}/despesas/nova`);
    const isBudget = pathname.startsWith(`${base}/orcamento`);

    return (
      <nav aria-label="Navegação inferior móvel" className="mobile-bottom-bar">
        <Link aria-current={isSummary ? "page" : undefined} className={`mobile-bottom-item ${isSummary ? "mobile-bottom-active" : ""}`} href={base} onClick={() => triggerHaptic("selection")}>
          <LayoutDashboard aria-hidden="true" size={20} />
          <span className="mobile-bottom-label">Resumo</span>
          <PendingHint />
        </Link>
        <Link aria-current={isExpenses ? "page" : undefined} className={`mobile-bottom-item ${isExpenses ? "mobile-bottom-active" : ""}`} href={`${base}/despesas`} onClick={() => triggerHaptic("selection")}>
          <Receipt aria-hidden="true" size={20} />
          <span className="mobile-bottom-label">Despesas</span>
          <PendingHint />
        </Link>
        {readOnlyWorkIds.includes(activeWorkId) || archivedWorkIds.includes(activeWorkId) ? null : (
          <div className="mobile-bottom-fab-wrap">
            <Link aria-label="Nova despesa" className="mobile-bottom-fab-trigger" href={`${base}/despesas/nova`} onClick={() => triggerHaptic("selection")}>
              <span className="mobile-bottom-fab">
                <Plus aria-hidden="true" size={26} strokeWidth={2.5} />
              </span>
              <span className="mobile-bottom-fab-label">Nova despesa</span>
            </Link>
          </div>
        )}
        {launcherWorkIds.includes(activeWorkId) ? null : (
          <Link aria-current={isBudget ? "page" : undefined} className={`mobile-bottom-item ${isBudget ? "mobile-bottom-active" : ""}`} href={`${base}/orcamento`} onClick={() => triggerHaptic("selection")}>
            <Calculator aria-hidden="true" size={20} />
            <span className="mobile-bottom-label">Orçamento</span>
            <PendingHint />
          </Link>
        )}
        {moreButton}
      </nav>
    );
  }

  const isObras = pathname === "/obras";
  return (
    <nav aria-label="Navegação inferior móvel" className="mobile-bottom-bar">
      <Link aria-current={isObras ? "page" : undefined} className={`mobile-bottom-item ${isObras ? "mobile-bottom-active" : ""}`} href="/obras" onClick={() => triggerHaptic("selection")}>
        <House aria-hidden="true" size={20} />
        <span className="mobile-bottom-label">Obras</span>
        <PendingHint />
      </Link>
      {moreButton}
    </nav>
  );
}
