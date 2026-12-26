"use client";

import { useState } from "react";
import { LogOut } from "lucide-react";
import { ConfirmDialog } from "@/components/ui";
import { useDraftUser } from "@/modules/expenses/draft-user";
import { clearExpenseDrafts } from "@/modules/expenses/expense-form-draft";
import { clearDrafts, listDrafts } from "@/modules/expenses/offline-queue";
import { clearPwaShellCache } from "@/modules/pwa/runtime";

export function LogoutButton({ className }: { className?: string } = {}) {
  const [error, setError] = useState("");
  const userId = useDraftUser();

  async function logout() {
    const offline = typeof navigator !== "undefined" && navigator.onLine === false;
    // Cancel delivery at the push provider, not just the database: a cron may already have claimed it.
    // Offline, não prende o usuário no dispositivo compartilhado: segue para limpar sessão local e rascunhos.
    try {
      if ("serviceWorker" in navigator) {
        const registration = await navigator.serviceWorker.getRegistration();
        const subscription = await registration?.pushManager?.getSubscription();
        if (subscription && !await subscription.unsubscribe() && !offline) throw new Error("Push unsubscribe failed");
        const notifications = await registration?.getNotifications?.();
        for (const notification of notifications ?? []) notification.close();
      }
    } catch {
      if (!offline) {
        setError("Não foi possível desativar os avisos deste aparelho. Tente sair novamente.");
        return;
      }
    }
    const { createSupabaseBrowserClient } = await import("@/lib/supabase/client");
    const supabase = createSupabaseBrowserClient();
    const { error: logoutError } = offline
      ? await supabase.auth.signOut({ scope: "local" })
      : await supabase.auth.signOut();
    if (logoutError && !offline) {
      setError("Não foi possível encerrar a sessão.");
      return;
    }
    // drafts belong to the user who wrote them: they do not outlive the session
    if (userId) {
      clearExpenseDrafts(userId);
      await clearDrafts(userId).catch(() => undefined);
    }
    await clearPwaShellCache();
    // Full navigation clears cached private RSC data at an authentication boundary.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- navegação completa de propósito (router.push manteria o cache RSC privado); o destino é fixo
    window.location.assign("/entrar");
  }

  return (
    <div className={className ? "w-full min-w-0" : "flex items-center gap-2"}>
      {error ? <span className="text-sm text-[var(--danger-text)]" role="alert">{error}</span> : null}
      <ConfirmDialog
        confirmLabel="Sair e apagar"
        description="Há despesas guardadas neste aparelho que ainda não foram enviadas. Se sair agora, elas serão apagadas."
        onConfirm={() => void logout()}
        title="Sair com despesas sem enviar?"
        tone="danger"
        trigger={(open) => (
          <button
            aria-label="Sair"
            className={className ?? "inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 text-sm font-semibold text-[var(--muted)] transition hover:bg-[var(--surface-soft)] hover:text-[var(--danger-text)]"}
            onClick={async () => {
              const pending = userId ? await listDrafts(userId).catch(() => []) : [];
              if (pending.length) open();
              else await logout();
            }}
            type="button"
          >
            <LogOut size={14} />
            <span>Sair</span>
          </button>
        )}
      />
    </div>
  );
}
