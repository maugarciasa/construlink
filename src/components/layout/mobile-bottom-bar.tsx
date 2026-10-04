"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  House,
  Landmark,
  LayoutDashboard,
  Menu,
  Plus,
  Settings2,
} from "lucide-react";
import type { NavigationWork } from "./navigation-links";
import { QuickActionSheet } from "./quick-action-sheet";

export interface MobileBottomBarProps {
  works?: NavigationWork[];
  onOpenMore?: () => void;
}

export function MobileBottomBar({ onOpenMore }: MobileBottomBarProps) {
  const pathname = usePathname();
  const [isActionSheetOpen, setIsActionSheetOpen] = useState(false);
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
  const activeWorkId = match && match[1] !== "nova" ? match[1] : null;

  function handleOpenMore() {
    setIsDrawerOpen(true);
    if (onOpenMore) {
      onOpenMore();
      return;
    }
    window.dispatchEvent(new CustomEvent("open-mobile-drawer"));
    const dialog = document.querySelector<HTMLDialogElement>("#mobile-navigation-dialog");
    if (dialog && !dialog.open) {
      dialog.showModal();
    }
  }

  if (activeWorkId) {
    const isOverview = pathname === `/obras/${activeWorkId}`;
    const isFinance = pathname.startsWith(`/obras/${activeWorkId}/financeiro`);
    const isProgress = pathname.startsWith(`/obras/${activeWorkId}/evolucao`);

    return (
      <>
        <nav aria-label="Navegação inferior móvel" className="mobile-bottom-bar">
          <Link
            aria-current={isOverview ? "page" : undefined}
            className={`mobile-bottom-item ${isOverview ? "mobile-bottom-active" : ""}`}
            href={`/obras/${activeWorkId}`}
          >
            <LayoutDashboard aria-hidden="true" size={20} />
            <span className="mobile-bottom-label">Início</span>
          </Link>

          <Link
            aria-current={isFinance ? "page" : undefined}
            className={`mobile-bottom-item ${isFinance ? "mobile-bottom-active" : ""}`}
            href={`/obras/${activeWorkId}/financeiro`}
          >
            <Landmark aria-hidden="true" size={20} />
            <span className="mobile-bottom-label">Financeiro</span>
          </Link>

          <div className="mobile-bottom-fab-wrap">
            <button
              aria-expanded={isActionSheetOpen}
              aria-haspopup="dialog"
              aria-label="Ação rápida na obra"
              className="mobile-bottom-fab-trigger"
              onClick={() => setIsActionSheetOpen(true)}
              type="button"
            >
              <span className="mobile-bottom-fab">
                <Plus aria-hidden="true" size={26} strokeWidth={2.5} />
              </span>
              <span className="mobile-bottom-fab-label">Ação rápida</span>
            </button>
          </div>

          <Link
            aria-current={isProgress ? "page" : undefined}
            className={`mobile-bottom-item ${isProgress ? "mobile-bottom-active" : ""}`}
            href={`/obras/${activeWorkId}/evolucao`}
          >
            <Activity aria-hidden="true" size={20} />
            <span className="mobile-bottom-label">Evolução</span>
          </Link>

          <button
            aria-controls="mobile-navigation-dialog"
            aria-expanded={isDrawerOpen}
            aria-haspopup="dialog"
            aria-label="Mais opções e seções da obra"
            className="mobile-bottom-item mobile-bottom-button"
            onClick={handleOpenMore}
            type="button"
          >
            <Menu aria-hidden="true" size={20} />
            <span className="mobile-bottom-label">Mais</span>
          </button>
        </nav>

        <QuickActionSheet
          isOpen={isActionSheetOpen}
          onClose={() => setIsActionSheetOpen(false)}
          workId={activeWorkId}
        />
      </>
    );
  }

  const isObras = pathname === "/obras";
  const isNova = pathname === "/obras/nova";
  const isConfig = pathname.startsWith("/configuracoes");

  return (
    <nav aria-label="Navegação inferior móvel" className="mobile-bottom-bar">
      <Link
        aria-current={isObras ? "page" : undefined}
        className={`mobile-bottom-item ${isObras ? "mobile-bottom-active" : ""}`}
        href="/obras"
      >
        <House aria-hidden="true" size={20} />
        <span className="mobile-bottom-label">Obras</span>
      </Link>

      <Link
        aria-current={isNova ? "page" : undefined}
        className={`mobile-bottom-item ${isNova ? "mobile-bottom-active" : ""}`}
        href="/obras/nova"
      >
        <Plus aria-hidden="true" size={20} />
        <span className="mobile-bottom-label">Nova Obra</span>
      </Link>

      <Link
        aria-current={isConfig ? "page" : undefined}
        className={`mobile-bottom-item ${isConfig ? "mobile-bottom-active" : ""}`}
        href="/configuracoes"
      >
        <Settings2 aria-hidden="true" size={20} />
        <span className="mobile-bottom-label">Ajustes</span>
      </Link>
    </nav>
  );
}
