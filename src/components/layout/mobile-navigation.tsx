"use client";

import { Menu, X } from "lucide-react";
import { useEffect, useRef } from "react";
import { LogoutButton } from "@/modules/auth/forms";
import { NavigationLinks, type NavigationWork } from "./navigation-links";

export function MobileNavigation({ works, readOnlyWorkIds }: { works: NavigationWork[]; readOnlyWorkIds?: string[] }) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    function handleOpenEvent() {
      const dialog = dialogRef.current;
      if (!dialog || dialog.open) return;
      dialog.showModal();
      requestAnimationFrame(() => dialog.querySelector<HTMLAnchorElement>("a")?.focus());
    }

    window.addEventListener("open-mobile-drawer", handleOpenEvent);
    return () => window.removeEventListener("open-mobile-drawer", handleOpenEvent);
  }, []);

  function openNavigation() {
    const dialog = dialogRef.current;
    if (!dialog || dialog.open) return;
    dialog.showModal();
    requestAnimationFrame(() => dialog.querySelector<HTMLAnchorElement>("a")?.focus());
  }

  return (
    <div className="mobile-navigation">
      <button
        aria-controls="mobile-navigation-dialog"
        aria-haspopup="dialog"
        className="app-action-button mobile-menu-trigger"
        onClick={openNavigation}
        type="button"
      >
        <Menu aria-hidden="true" size={19} />
        <span className="sr-only">Abrir navegação</span>
      </button>
      <dialog
        aria-labelledby="mobile-navigation-title"
        className="mobile-drawer"
        id="mobile-navigation-dialog"
        onClick={(event) => {
          if (event.target === dialogRef.current) dialogRef.current.close();
        }}
        ref={dialogRef}
      >
        <div className="mobile-drawer-header">
          <span className="mobile-drawer-title" id="mobile-navigation-title">Navegação principal</span>
          <button
            aria-label="Fechar navegação"
            className="app-action-button mobile-drawer-close"
            onClick={() => dialogRef.current?.close()}
            type="button"
          >
            <X aria-hidden="true" size={19} />
          </button>
        </div>
        <NavigationLinks readOnlyWorkIds={readOnlyWorkIds} works={works} onNavigate={() => dialogRef.current?.close()} />
        <div className="mobile-drawer-footer">
          <LogoutButton />
        </div>
      </dialog>
    </div>
  );
}
