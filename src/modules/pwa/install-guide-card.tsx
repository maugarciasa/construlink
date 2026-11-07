"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { CheckCircle2, Download, MoreVertical, Smartphone, SquareArrowUp } from "lucide-react";
import { Card } from "@/components/ui";

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

const subscribeNever = () => () => undefined;

function getIsStandalone(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    Boolean((navigator as unknown as { standalone?: boolean }).standalone)
  );
}

function getIsIos(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  return /iPhone|iPad|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

export function InstallGuideCard() {
  const isHydrated = useSyncExternalStore(subscribeNever, () => true, () => false);
  const isStandalone = useSyncExternalStore(subscribeNever, getIsStandalone, () => false);
  const isIOS = useSyncExternalStore(subscribeNever, getIsIos, () => false);

  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);
  const [installedSuccessfully, setInstalledSuccessfully] = useState(false);

  useEffect(() => {
    const handlePrompt = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as InstallPromptEvent);
    };

    const handleInstalled = () => {
      setInstallPrompt(null);
      setInstalledSuccessfully(true);
    };

    window.addEventListener("beforeinstallprompt", handlePrompt);
    window.addEventListener("appinstalled", handleInstalled);

    return () => {
      window.removeEventListener("beforeinstallprompt", handlePrompt);
      window.removeEventListener("appinstalled", handleInstalled);
    };
  }, []);

  async function handleInstallClick() {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const result = await installPrompt.userChoice;
    if (result.outcome === "accepted") {
      setInstalledSuccessfully(true);
    }
    setInstallPrompt(null);
  }

  if (!isHydrated) return null;

  if (isStandalone || installedSuccessfully) {
    return (
      <Card className="grid gap-2 border-[var(--line)] bg-[var(--surface-soft)]">
        <div className="flex items-center gap-2 text-sm font-bold text-[var(--success-text)]">
          <CheckCircle2 aria-hidden="true" size={18} />
          <span>Aplicativo instalado na tela de início</span>
        </div>
        <p className="text-xs text-[var(--muted)]">
          Você já está acessando o Construlink em modo aplicativo dedicado no seu aparelho.
        </p>
      </Card>
    );
  }

  return (
    <Card className="grid gap-3">
      <div className="flex items-center gap-2">
        <Smartphone aria-hidden="true" className="text-[var(--action)]" size={18} />
        <h2 className="text-base font-bold">Instalar aplicativo no celular</h2>
      </div>

      <p className="text-sm text-[var(--muted)]">
        Tenha o Construlink direto na sua tela de início para abrir com um toque, navegar em tela cheia e agilizar o registro no canteiro.
      </p>

      {installPrompt ? (
        <div className="pt-1">
          <button className="ui-button ui-button-primary" onClick={handleInstallClick} type="button">
            <Download aria-hidden="true" size={16} />
            <span>Instalar app agora</span>
          </button>
        </div>
      ) : isIOS ? (
        <div className="grid gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface-soft)] p-3 text-xs text-[var(--text)]">
          <p className="font-semibold text-sm text-[var(--text)]">Como instalar no iPhone ou iPad:</p>
          <ol className="grid gap-1.5 list-decimal pl-4 text-[var(--muted)]">
            <li>Abra este site no <strong>Safari</strong>.</li>
            <li>
              Toque no botão de <strong>Compartilhar</strong> (ícone do quadrado com a seta para cima <SquareArrowUp aria-hidden="true" size={14} className="inline-block align-text-bottom mx-1 text-[var(--action)]" /> na barra inferior).
            </li>
            <li>Role a lista para baixo e toque em <strong>Adicionar à Tela de Início</strong>.</li>
            <li>Confirme no canto superior direito tocando em <strong>Adicionar</strong>.</li>
          </ol>
        </div>
      ) : (
        <div className="grid gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface-soft)] p-3 text-xs text-[var(--text)]">
          <p className="font-semibold text-sm text-[var(--text)]">Como instalar no Android / Navegador:</p>
          <ol className="grid gap-1.5 list-decimal pl-4 text-[var(--muted)]">
            <li>Abra o menu de opções (<MoreVertical aria-hidden="true" size={14} className="inline-block align-text-bottom mx-0.5 text-[var(--muted)]" />) no canto superior do navegador Chrome.</li>
            <li>Selecione <strong>Instalar aplicativo</strong> ou <strong>Adicionar à tela inicial</strong>.</li>
            <li>Confirme a instalação quando solicitado.</li>
          </ol>
        </div>
      )}
    </Card>
  );
}
