import { createSupabaseServerClient } from "@/lib/supabase/server";
import { AlertsForm } from "@/modules/notifications/alerts-form";
import { loadPrefs } from "@/modules/notifications/service";

export const metadata = { title: "Avisos" };

export default async function AlertsPage() {
  // lida em tempo de execução no servidor; só a chave pública chega ao navegador
  const vapidPublicKey = process.env.VAPID_PUBLIC_KEY ?? null;
  const prefs = vapidPublicKey ? await loadPrefs(await createSupabaseServerClient()) : null;

  return (
    <div className="grid gap-6">
      <div>
        <p className="ui-page-eyebrow">Conta</p>
        <h1 className="ui-page-title">Avisos</h1>
        <p className="ui-page-description">Receba no celular um aviso quando uma conta a pagar estiver perto de vencer.</p>
      </div>
      {vapidPublicKey && prefs ? (
        <AlertsForm daysBefore={prefs.daysBefore} devices={prefs.devices} enabled={prefs.enabled} vapidPublicKey={vapidPublicKey} />
      ) : (
        <p className="text-sm text-[var(--muted)]" role="status">Avisos indisponíveis no momento.</p>
      )}
    </div>
  );
}
