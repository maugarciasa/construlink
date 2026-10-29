"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import "./runtime.css";

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

async function clearPwaShellCacheInPage() {
  if (!("caches" in window)) return;
  const names = await window.caches.keys();
  await Promise.all(
    names
      .filter((name) => name.startsWith("construlink-shell-") && name !== "construlink-shell-v3")
      .map((name) => window.caches.delete(name)),
  );
}

export async function clearPwaShellCache() {
  if (!("serviceWorker" in navigator) || !("MessageChannel" in window)) {
    await clearPwaShellCacheInPage().catch(() => undefined);
    return;
  }
  const registration = await navigator.serviceWorker.getRegistration("/");
  const worker = registration?.active;
  if (!worker) {
    await clearPwaShellCacheInPage().catch(() => undefined);
    return;
  }
  await new Promise<void>((resolve) => {
    const channel = new MessageChannel();
    const finish = () => {
      window.clearTimeout(timeout);
      channel.port1.close();
      resolve();
    };
    const timeout = window.setTimeout(() => {
      channel.port2.close();
      void clearPwaShellCacheInPage().then(finish, finish);
    }, 1_500);
    channel.port1.onmessage = finish;
    try {
      worker.postMessage({ type: "CLEAR_PWA_SHELL" }, [channel.port2]);
    } catch {
      void clearPwaShellCacheInPage().then(finish, finish);
    }
  });
}

export const PWA_DISMISS_KEY = "construlink-pwa-dismissed-until";
export const PWA_DISMISS_MS = 30 * 24 * 60 * 60 * 1000;

export function isPwaInstallDismissed(now = Date.now()): boolean {
  try {
    if (typeof window !== "undefined" && window.matchMedia?.("(display-mode: standalone)").matches) {
      return true;
    }
    const raw = window.localStorage.getItem(PWA_DISMISS_KEY);
    if (!raw) return false;
    const until = Number(raw);
    return Number.isFinite(until) && until > now;
  } catch {
    return false;
  }
}

export function dismissPwaInstall(now = Date.now()): void {
  try {
    window.localStorage.setItem(PWA_DISMISS_KEY, String(now + PWA_DISMISS_MS));
  } catch {
    // Storage unavailable; dismissal still applies to the current in-memory prompt.
  }
}

export function isIosSafari(): boolean {
  if (typeof window === "undefined" || typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  const isIOS =
    /iPhone|iPad|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const isStandalone =
    window.matchMedia?.("(display-mode: standalone)").matches ||
    Boolean((navigator as unknown as { standalone?: boolean }).standalone);
  return isIOS && !isStandalone;
}

const subscribeNever = () => () => undefined;

function getIosGuideNeeded(): boolean {
  return isIosSafari() && !isPwaInstallDismissed();
}

export function PwaRuntime() {
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);
  const [iosDismissed, setIosDismissed] = useState(false);
  const isIos = useSyncExternalStore(subscribeNever, getIosGuideNeeded, () => false);

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => undefined);
    }

    const onInstallAvailable = (event: Event) => {
      event.preventDefault();
      if (isPwaInstallDismissed()) return;
      setInstallPrompt(event as InstallPromptEvent);
    };
    const onInstalled = () => {
      setInstallPrompt(null);
      setIosDismissed(true);
    };
    window.addEventListener("beforeinstallprompt", onInstallAvailable);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onInstallAvailable);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  async function install() {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === "dismissed") dismissPwaInstall();
    setInstallPrompt(null);
  }

  function dismiss() {
    dismissPwaInstall();
    setInstallPrompt(null);
    setIosDismissed(true);
  }

  if (isIos && !iosDismissed) {
    return (
      <aside aria-label="Instalação do aplicativo" className="pwa-install-notice pwa-ios-notice">
        <div className="pwa-notice-content">
          <p className="pwa-notice-title">Instale o Construlink no seu iPhone</p>
          <p className="pwa-notice-sub">
            Toque em <strong>Compartilhar</strong> (ícone <span aria-hidden="true">⎋</span> na barra inferior do Safari) e selecione <strong>Adicionar à Tela de Início</strong>.
          </p>
        </div>
        <div className="pwa-install-actions">
          <button className="pwa-dismiss" onClick={dismiss} type="button">Entendi</button>
        </div>
      </aside>
    );
  }

  if (!installPrompt) return null;

  return (
    <aside aria-label="Instalação do aplicativo" className="pwa-install-notice">
      <div className="pwa-notice-content">
        <p className="pwa-notice-title">Tenha o Construlink na tela inicial.</p>
        <p className="pwa-notice-sub">Acesso instantâneo e navegação em tela cheia no canteiro de obras.</p>
      </div>
      <div className="pwa-install-actions">
        <button className="pwa-install" onClick={install} type="button">Instalar app</button>
        <button className="pwa-dismiss" onClick={dismiss} type="button">Agora não</button>
      </div>
    </aside>
  );
}
