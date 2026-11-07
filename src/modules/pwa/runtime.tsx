"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Sparkles, SquareArrowUp } from "lucide-react";
import { triggerHaptic } from "@/lib/haptics";
import { VERSAO } from "@/lib/versao";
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
      .filter((name) => name.startsWith("construlink-shell-") && name !== "construlink-shell-v4")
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

export const PWA_UPDATE_DISMISS_KEY = "construlink-pwa-update-dismissed";
export const PWA_UPDATE_DISMISS_MS = 60 * 60 * 1000; // 1 hora

export function isPwaUpdateDismissed(version: string, now = Date.now()): boolean {
  try {
    if (typeof window === "undefined" || !window.sessionStorage) return false;
    const raw = window.sessionStorage.getItem(PWA_UPDATE_DISMISS_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as { version: string; until: number };
    return parsed.version === version && parsed.until > now;
  } catch {
    return false;
  }
}

export function dismissPwaUpdate(version: string, now = Date.now()): void {
  try {
    if (typeof window === "undefined" || !window.sessionStorage) return;
    window.sessionStorage.setItem(
      PWA_UPDATE_DISMISS_KEY,
      JSON.stringify({ version, until: now + PWA_UPDATE_DISMISS_MS }),
    );
  } catch {
    // Storage unavailable
  }
}

export async function checkAppLiveVersion(): Promise<string | null> {
  if (typeof window === "undefined" || (typeof navigator !== "undefined" && !navigator.onLine)) {
    return null;
  }
  try {
    const res = await fetch("/api/health/live", {
      cache: "no-store",
      headers: { "x-pwa-check": "1" },
    });
    if (!res.ok) return null;
    const liveVersion = res.headers.get("x-versao");
    if (liveVersion && liveVersion !== VERSAO && liveVersion !== "dev" && VERSAO !== "dev") {
      return liveVersion;
    }
  } catch {
    // Falha de rede ou offline
  }
  return null;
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
  const [updateVersion, setUpdateVersion] = useState<string | null>(null);
  const isIos = useSyncExternalStore(subscribeNever, getIosGuideNeeded, () => false);
  const checkTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker
        .register("/sw.js", { scope: "/" })
        .then((reg) => {
          if (reg.waiting && navigator.serviceWorker.controller) {
            setUpdateVersion((curr) => curr ?? "nova");
          }
          reg.addEventListener("updatefound", () => {
            const newWorker = reg.installing;
            if (!newWorker) return;
            newWorker.addEventListener("statechange", () => {
              if (newWorker.state === "installed" && navigator.serviceWorker.controller) {
                setUpdateVersion((curr) => curr ?? "nova");
              }
            });
          });
        })
        .catch(() => undefined);
    }

    const checkUpdate = async () => {
      const version = await checkAppLiveVersion();
      if (version && !isPwaUpdateDismissed(version)) {
        setUpdateVersion(version);
      }
    };

    checkTimerRef.current = window.setTimeout(() => {
      void checkUpdate();
    }, 3_000);

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        if ("serviceWorker" in navigator) {
          navigator.serviceWorker.getRegistration("/").then((reg) => reg?.update()).catch(() => undefined);
        }
        void checkUpdate();
      }
    };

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
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      if (checkTimerRef.current !== null) window.clearTimeout(checkTimerRef.current);
      window.removeEventListener("beforeinstallprompt", onInstallAvailable);
      window.removeEventListener("appinstalled", onInstalled);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, []);

  async function applyUpdate() {
    triggerHaptic("light");
    if ("serviceWorker" in navigator) {
      try {
        const reg = await navigator.serviceWorker.getRegistration("/");
        if (reg?.waiting) {
          reg.waiting.postMessage({ type: "SKIP_WAITING" });
        }
      } catch {
        // Falha silenciosa
      }
    }
    await clearPwaShellCache();
    window.location.reload();
  }

  function dismissUpdate() {
    if (updateVersion) {
      dismissPwaUpdate(updateVersion);
    }
    setUpdateVersion(null);
  }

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

  if (updateVersion) {
    return (
      <aside
        aria-label="Atualização disponível"
        aria-live="polite"
        className="pwa-update-notice"
        role="status"
      >
        <div className="pwa-update-icon-wrapper" aria-hidden="true">
          <Sparkles className="pwa-update-icon" size={18} />
        </div>
        <div className="pwa-notice-content">
          <p className="pwa-notice-title">
            {updateVersion === "nova" ? "Nova versão pronta para uso" : `Atualização disponível (v${updateVersion})`}
          </p>
          <p className="pwa-notice-sub">
            Toque para carregar as melhorias e correções recentes.
          </p>
        </div>
        <div className="pwa-update-actions">
          <button className="pwa-update-btn" onClick={applyUpdate} type="button">
            Atualizar
          </button>
          <button aria-label="Lembrar mais tarde" className="pwa-update-dismiss" onClick={dismissUpdate} type="button">
            Depois
          </button>
        </div>
      </aside>
    );
  }

  if (isIos && !iosDismissed) {
    return (
      <aside aria-label="Instalação do aplicativo" className="pwa-install-notice pwa-ios-notice">
        <div className="pwa-notice-content">
          <p className="pwa-notice-title">Instale o Construlink no seu iPhone</p>
          <p className="pwa-notice-sub">
            Toque em <strong>Compartilhar</strong> (ícone <SquareArrowUp aria-hidden="true" size={14} className="inline-block align-text-bottom mx-0.5 text-[var(--action)]" /> na barra inferior do Safari) e selecione <strong>Adicionar à Tela de Início</strong>.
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
