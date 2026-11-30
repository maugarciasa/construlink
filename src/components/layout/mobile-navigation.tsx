"use client";

import Link from "next/link";
import { User, X } from "lucide-react";
import { useCallback, useEffect, useRef } from "react";
import { triggerHaptic } from "@/lib/haptics";
import { LogoutButton } from "@/modules/auth/logout-button";
import { NavigationLinks, type NavigationWork } from "./navigation-links";
import { VERSAO } from "@/lib/versao";

export function MobileNavigation({ works, readOnlyWorkIds, launcherWorkIds }: { works: NavigationWork[]; readOnlyWorkIds?: string[]; launcherWorkIds?: string[] }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  const previousOverflow = useRef("");
  const touchStartY = useRef(0);
  const touchDeltaY = useRef(0);
  const touchPrevY = useRef(0);
  const touchPrevTime = useRef(0);
  const touchVelocity = useRef(0);
  const isDragging = useRef(false);
  const thresholdTriggered = useRef(false);
  const closeTimeout = useRef<number | null>(null);

  const openNavigation = useCallback((trigger?: HTMLElement) => {
    const dialog = dialogRef.current;
    if (!dialog || dialog.open) return;
    triggerRef.current = trigger ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    previousOverflow.current = document.body.style.overflow;
    dialog.showModal();
    document.body.style.overflow = "hidden";
    dialog.querySelector<HTMLAnchorElement>("a")?.focus();
  }, []);

  function handleTouchStart(e: React.TouchEvent) {
    if (closeTimeout.current !== null) {
      window.clearTimeout(closeTimeout.current);
      closeTimeout.current = null;
    }
    const y = e.touches[0].clientY;
    touchStartY.current = y;
    touchPrevY.current = y;
    const now = performance.now();
    touchPrevTime.current = now;
    touchVelocity.current = 0;
    touchDeltaY.current = 0;
    thresholdTriggered.current = false;
    isDragging.current = true;
  }

  function handleTouchMove(e: React.TouchEvent) {
    if (!isDragging.current || !dialogRef.current) return;
    const currentY = e.touches[0].clientY;
    const now = performance.now();
    const timeDelta = now - touchPrevTime.current;
    if (timeDelta > 0) {
      touchVelocity.current = (currentY - touchPrevY.current) / timeDelta;
      touchPrevY.current = currentY;
      touchPrevTime.current = now;
    }

    const rawDiff = currentY - touchStartY.current;
    if (rawDiff > 0) {
      touchDeltaY.current = rawDiff;
      dialogRef.current.style.transform = `translateY(${rawDiff}px)`;
      dialogRef.current.style.transition = "none";

      if (rawDiff >= 75 && !thresholdTriggered.current) {
        thresholdTriggered.current = true;
        triggerHaptic("selection");
      } else if (rawDiff < 60 && thresholdTriggered.current) {
        thresholdTriggered.current = false;
      }
    } else {
      const rubber = -Math.min(24, Math.pow(Math.abs(rawDiff), 0.65) * 1.8);
      touchDeltaY.current = rubber;
      dialogRef.current.style.transform = `translateY(${rubber}px)`;
      dialogRef.current.style.transition = "none";
    }
  }

  function handleTouchEnd() {
    if (!isDragging.current || !dialogRef.current) return;
    isDragging.current = false;
    const dialog = dialogRef.current;
    const delta = touchDeltaY.current;
    const velocity = touchVelocity.current;

    const shouldClose = delta > 75 || (delta > 25 && velocity > 0.45);

    if (shouldClose) {
      triggerHaptic("light");
      const prefersReduced = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      if (prefersReduced) {
        dialog.style.transform = "";
        dialog.style.opacity = "";
        dialog.style.transition = "";
        dialog.close();
      } else {
        dialog.style.transition = "transform var(--duration-normal) var(--ease-drawer), opacity var(--duration-fast) var(--ease-out)";
        dialog.style.transform = "translateY(100%)";
        dialog.style.opacity = "0";
        closeTimeout.current = window.setTimeout(() => {
          dialog.close();
          dialog.style.transform = "";
          dialog.style.opacity = "";
          dialog.style.transition = "";
          closeTimeout.current = null;
        }, 220);
      }
    } else {
      dialog.style.transition = "transform 320ms cubic-bezier(0.32, 0.72, 0, 1)";
      dialog.style.transform = "translateY(0)";
      closeTimeout.current = window.setTimeout(() => {
        if (dialog) dialog.style.transition = "";
        closeTimeout.current = null;
      }, 320);
    }
    touchDeltaY.current = 0;
    touchVelocity.current = 0;
    thresholdTriggered.current = false;
  }

  function handleTouchCancel() {
    if (!isDragging.current) return;
    isDragging.current = false;
    touchDeltaY.current = 0;
    touchVelocity.current = 0;
    thresholdTriggered.current = false;
    const dialog = dialogRef.current;
    if (dialog) {
      dialog.style.transform = "";
      dialog.style.opacity = "";
      dialog.style.transition = "";
    }
  }

  useEffect(() => {
    const dialog = dialogRef.current;
    function handleOpenEvent(event: Event) {
      openNavigation((event as CustomEvent<{ trigger?: HTMLElement }>).detail?.trigger);
    }
    function handleClose() {
      if (closeTimeout.current !== null) {
        window.clearTimeout(closeTimeout.current);
        closeTimeout.current = null;
      }
      if (dialog) {
        dialog.style.transform = "";
        dialog.style.opacity = "";
        dialog.style.transition = "";
      }
      document.body.style.overflow = previousOverflow.current;
      if (triggerRef.current?.getClientRects().length) triggerRef.current.focus();
    }
    const desktop = window.matchMedia("(min-width: 48rem)");
    function handleResize() {
      if (desktop.matches && dialog?.open) dialog.close();
    }

    window.addEventListener("open-mobile-drawer", handleOpenEvent);
    dialog?.addEventListener("close", handleClose);
    desktop.addEventListener("change", handleResize);
    return () => {
      if (closeTimeout.current !== null) window.clearTimeout(closeTimeout.current);
      window.removeEventListener("open-mobile-drawer", handleOpenEvent);
      dialog?.removeEventListener("close", handleClose);
      desktop.removeEventListener("change", handleResize);
      if (dialog?.open) document.body.style.overflow = previousOverflow.current;
    };
  }, [openNavigation]);

  return (
    // Aberto só pelo "Mais" da barra inferior (alcance do polegar); evento open-mobile-drawer.
    <div className="mobile-navigation">
      <dialog
        aria-labelledby="mobile-navigation-title"
        className="mobile-drawer"
        id="mobile-navigation-dialog"
        onClick={(event) => {
          if (event.target !== event.currentTarget) return;
          const bounds = event.currentTarget.getBoundingClientRect();
          if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) {
            event.currentTarget.close();
          }
        }}
        ref={dialogRef}
      >
        <div
          className="mobile-drawer-handle-zone cursor-grab touch-none"
          onTouchCancel={handleTouchCancel}
          onTouchEnd={handleTouchEnd}
          onTouchMove={handleTouchMove}
          onTouchStart={handleTouchStart}
        >
          <div aria-hidden="true" className="mobile-drawer-handle" />
        </div>
        <div
          className="mobile-drawer-header touch-none"
          onTouchCancel={handleTouchCancel}
          onTouchEnd={handleTouchEnd}
          onTouchMove={handleTouchMove}
          onTouchStart={handleTouchStart}
        >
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
        <NavigationLinks moreOnly launcherWorkIds={launcherWorkIds} readOnlyWorkIds={readOnlyWorkIds} works={works} onNavigate={() => dialogRef.current?.close()} />
        <div className="mobile-drawer-footer">
          <div className="mobile-drawer-footer-actions">
            <Link className="mobile-drawer-footer-btn" href="/conta" onClick={() => dialogRef.current?.close()}>
              <User aria-hidden="true" size={16} />
              <span>Minha conta</span>
            </Link>
            <LogoutButton className="mobile-drawer-footer-btn mobile-drawer-footer-btn-danger" />
          </div>
          <div className="mobile-drawer-meta">
            <span>Construlink</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">v{VERSAO}</span>
          </div>
        </div>
      </dialog>
    </div>
  );
}
