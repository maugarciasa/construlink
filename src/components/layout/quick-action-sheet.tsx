"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Activity,
  Camera,
  PlusCircle,
  ShoppingBag,
  X,
} from "lucide-react";

export interface QuickActionSheetProps {
  isOpen: boolean;
  onClose: () => void;
  workId: string;
}

export function QuickActionSheet({
  isOpen,
  onClose,
  workId,
}: QuickActionSheetProps) {
  const sheetRef = useRef<HTMLDivElement>(null);
  const [isClosing, setIsClosing] = useState(false);
  const closingRef = useRef(false);

  const handleDismiss = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    setIsClosing(true);
    setTimeout(() => {
      closingRef.current = false;
      setIsClosing(false);
      onClose();
    }, 160);
  }, [onClose]);

  useEffect(() => {
    if (!isOpen) return;

    const previousActiveElement = document.activeElement as HTMLElement | null;
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    // Focus the first interactive element
    requestAnimationFrame(() => {
      const focusable = sheetRef.current?.querySelectorAll<HTMLElement>(
        'a, button, [tabindex]:not([tabindex="-1"])'
      );
      if (focusable && focusable.length > 0) {
        focusable[0].focus();
      }
    });

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        handleDismiss();
        return;
      }

      if (event.key === "Tab") {
        const focusable = sheetRef.current?.querySelectorAll<HTMLElement>(
          'a, button, [tabindex]:not([tabindex="-1"])'
        );
        if (!focusable || focusable.length === 0) return;

        const first = focusable[0];
        const last = focusable[focusable.length - 1];

        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = originalOverflow;
      previousActiveElement?.focus?.();
    };
  }, [isOpen, handleDismiss]);

  if (!isOpen) return null;

  return (
    <div
      className={`quick-action-backdrop ${isClosing ? "quick-action-backdrop-closing" : ""}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          handleDismiss();
        }
      }}
    >
      <div
        aria-label="Ações rápidas da obra"
        aria-labelledby="quick-action-title"
        aria-modal="true"
        className={`quick-action-sheet ${isClosing ? "quick-action-sheet-closing" : ""}`}
        ref={sheetRef}
        role="dialog"
      >
        <div className="quick-action-header">
          <div className="quick-action-title-group">
            <span className="quick-action-eyebrow">Ações Rápidas</span>
            <h2 className="quick-action-title" id="quick-action-title">
              O que você deseja registrar?
            </h2>
          </div>
          <button
            aria-label="Fechar ações rápidas"
            className="quick-action-close"
            onClick={handleDismiss}
            type="button"
          >
            <X aria-hidden="true" size={20} />
          </button>
        </div>

        <div className="quick-action-grid">
          <Link
            className="quick-action-button quick-action-primary-highlight"
            href={`/obras/${workId}/financeiro/novo`}
            onClick={onClose}
          >
            <span className="quick-action-icon-wrap action-icon-expense">
              <PlusCircle aria-hidden="true" size={22} />
            </span>
            <div className="quick-action-text">
              <strong className="quick-action-name">Nova Despesa</strong>
              <span className="quick-action-desc">Lançar valor pago ou a pagar</span>
            </div>
          </Link>

          <Link
            className="quick-action-button"
            href={`/obras/${workId}/comprovantes`}
            onClick={onClose}
          >
            <span className="quick-action-icon-wrap action-icon-receipt">
              <Camera aria-hidden="true" size={22} />
            </span>
            <div className="quick-action-text">
              <strong className="quick-action-name">Escanear Comprovante</strong>
              <span className="quick-action-desc">Tirar foto de nota ou recibo</span>
            </div>
          </Link>

          <Link
            className="quick-action-button"
            href={`/obras/${workId}/compras`}
            onClick={onClose}
          >
            <span className="quick-action-icon-wrap action-icon-purchase">
              <ShoppingBag aria-hidden="true" size={22} />
            </span>
            <div className="quick-action-text">
              <strong className="quick-action-name">Nova Compra</strong>
              <span className="quick-action-desc">Cotações e pedidos de materiais</span>
            </div>
          </Link>

          <Link
            className="quick-action-button"
            href={`/obras/${workId}/evolucao`}
            onClick={onClose}
          >
            <span className="quick-action-icon-wrap action-icon-progress">
              <Activity aria-hidden="true" size={22} />
            </span>
            <div className="quick-action-text">
              <strong className="quick-action-name">Evolução da Obra</strong>
              <span className="quick-action-desc">Avanço de etapas e medições</span>
            </div>
          </Link>
        </div>

        <div className="quick-action-footer">
          <button
            className="ui-button ui-button-secondary w-full"
            onClick={handleDismiss}
            type="button"
          >
            Cancelar
          </button>
        </div>
      </div>
    </div>
  );
}
