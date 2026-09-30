"use client";

import { useEffect, useRef } from "react";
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

  useEffect(() => {
    if (!isOpen) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      aria-label="Ações rápidas da obra"
      aria-modal="true"
      className="quick-action-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
      role="dialog"
    >
      <div className="quick-action-sheet" ref={sheetRef}>
        <div className="quick-action-header">
          <div className="quick-action-title-group">
            <span className="quick-action-eyebrow">Ações Rápidas</span>
            <h2 className="quick-action-title">O que você deseja registrar?</h2>
          </div>
          <button
            aria-label="Fechar ações rápidas"
            className="quick-action-close"
            onClick={onClose}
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
            onClick={onClose}
            type="button"
          >
            Cancelar
          </button>
        </div>
      </div>
    </div>
  );
}
