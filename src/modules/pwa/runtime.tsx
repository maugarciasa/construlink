"use client";

import { useEffect, useState } from "react";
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
      .filter((name) => name.startsWith("construlink-shell-") && name !== "construlink-shell-v2")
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

export function PwaRuntime() {
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => undefined);
    }

    const onInstallAvailable = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPromptEvent);
    };
    const onInstalled = () => setInstallPrompt(null);
    window.addEventListener("beforeinstallprompt", onInstallAvailable);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onInstallAvailable);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (!installPrompt) return null;

  async function install() {
    if (!installPrompt) return;
    await installPrompt.prompt();
    await installPrompt.userChoice;
    setInstallPrompt(null);
  }

  return (
    <aside aria-label="Instalação do aplicativo" className="pwa-install-notice">
      <p>Tenha o Construlink na tela inicial.</p>
      <div className="pwa-install-actions">
        <button className="pwa-install" onClick={install} type="button">Instalar app</button>
        <button className="pwa-dismiss" onClick={() => setInstallPrompt(null)} type="button">Agora não</button>
      </div>
    </aside>
  );
}
