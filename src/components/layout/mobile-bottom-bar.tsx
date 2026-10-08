"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Calculator, House, LayoutDashboard, Menu, Plus, Receipt } from "lucide-react";
import type { NavigationWork } from "./navigation-links";

export interface MobileBottomBarProps {
  works?: NavigationWork[];
  /** Obras compartilhadas comigo: sem atalho de "Nova despesa". */
  readOnlyWorkIds?: string[];
  onOpenMore?: () => void;
}

export function MobileBottomBar({ onOpenMore, readOnlyWorkIds = [] }: MobileBottomBarProps) {
  const pathname = usePathname();
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);

  useEffect(() => {
    const dialog = document.querySelector<HTMLDialogElement>("#mobile-navigation-dialog");
    if (!dialog) return;
    const updateState = () => setIsDrawerOpen(dialog.open);
    dialog.addEventListener("close", updateState);
    window.addEventListener("open-mobile-drawer", updateState);
    return () => {
      dialog.removeEventListener("close", updateState);
      window.removeEventListener("open-mobile-drawer", updateState);
    };
  }, []);

  const match = pathname.match(/^\/obras\/([^/]+)/);
  const activeWorkId = match ? match[1] : null;

  function handleOpenMore() {
    setIsDrawerOpen(true);
    if (onOpenMore) {
      onOpenMore();
      return;
    }
    window.dispatchEvent(new CustomEvent("open-mobile-drawer"));
    const dialog = document.querySelector<HTMLDialogElement>("#mobile-navigation-dialog");
    if (dialog && !dialog.open) dialog.showModal();
  }

  if (activeWorkId) {
    const base = `/obras/${activeWorkId}`;
    const isSummary = pathname === base;
    const isExpenses = pathname.startsWith(`${base}/despesas`) && !pathname.startsWith(`${base}/despesas/nova`);
    const isBudget = pathname.startsWith(`${base}/orcamento`);

    return (
      <nav aria-label="Navegação inferior móvel" className="mobile-bottom-bar">
        <Link aria-current={isSummary ? "page" : undefined} className={`mobile-bottom-item ${isSummary ? "mobile-bottom-active" : ""}`} href={base}>
          <LayoutDashboard aria-hidden="true" size={20} />
          <span className="mobile-bottom-label">Resumo</span>
        </Link>
        <Link aria-current={isExpenses ? "page" : undefined} className={`mobile-bottom-item ${isExpenses ? "mobile-bottom-active" : ""}`} href={`${base}/despesas`}>
          <Receipt aria-hidden="true" size={20} />
          <span className="mobile-bottom-label">Despesas</span>
        </Link>
        {readOnlyWorkIds.includes(activeWorkId) ? null : (
          <div className="mobile-bottom-fab-wrap">
            <Link aria-label="Nova despesa" className="mobile-bottom-fab-trigger" href={`${base}/despesas/nova`}>
              <span className="mobile-bottom-fab">
                <Plus aria-hidden="true" size={26} strokeWidth={2.5} />
              </span>
              <span className="mobile-bottom-fab-label">Nova despesa</span>
            </Link>
          </div>
        )}
        <Link aria-current={isBudget ? "page" : undefined} className={`mobile-bottom-item ${isBudget ? "mobile-bottom-active" : ""}`} href={`${base}/orcamento`}>
          <Calculator aria-hidden="true" size={20} />
          <span className="mobile-bottom-label">Orçamento</span>
        </Link>
        <button
          aria-controls="mobile-navigation-dialog"
          aria-expanded={isDrawerOpen}
          aria-haspopup="dialog"
          aria-label="Mais seções da obra"
          className="mobile-bottom-item mobile-bottom-button"
          onClick={handleOpenMore}
          type="button"
        >
          <Menu aria-hidden="true" size={20} />
          <span className="mobile-bottom-label">Mais</span>
        </button>
      </nav>
    );
  }

  const isObras = pathname === "/obras";
  return (
    <nav aria-label="Navegação inferior móvel" className="mobile-bottom-bar">
      <Link aria-current={isObras ? "page" : undefined} className={`mobile-bottom-item ${isObras ? "mobile-bottom-active" : ""}`} href="/obras">
        <House aria-hidden="true" size={20} />
        <span className="mobile-bottom-label">Obras</span>
      </Link>
    </nav>
  );
}
