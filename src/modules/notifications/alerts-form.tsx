"use client";

import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import { Button, Card, CardContent, CardHeader, FieldError, FieldLabel } from "@/components/ui";
import { keepFieldsOnSubmit } from "@/modules/shared/keep-fields";
import type { ActionState } from "@/modules/shared/result";
import { savePrefsAction, subscribeAction, unsubscribeAction } from "./actions";

const UNSUPPORTED = "Este aparelho não recebe avisos. No iPhone, instale o app na tela inicial (Compartilhar → Adicionar à Tela de Início) e abra por lá.";
const DENIED = "Os avisos estão bloqueados neste navegador. Libere as notificações do Construlink nas configurações do site ou do aparelho e tente de novo.";
const DAY_OPTIONS = [
  { value: 0, label: "Só no dia" },
  { value: 1, label: "1 dia antes" },
  { value: 2, label: "2 dias antes" },
  { value: 3, label: "3 dias antes" },
  { value: 5, label: "5 dias antes" },
  { value: 7, label: "7 dias antes" },
];

function urlBase64ToUint8Array(base64: string) {
  const padded = (base64 + "=".repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(padded);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

export function AlertsForm({ vapidPublicKey, enabled, daysBefore, devices }: {
  vapidPublicKey: string | null;
  enabled: boolean;
  daysBefore: number;
  devices: number;
}) {
  const [prefsState, savePrefs, prefsPending] = useActionState<ActionState, FormData>(savePrefsAction, {});
  const [subState, subscribe, subPending] = useActionState<ActionState, FormData>(subscribeAction, {});
  const [unsubState, unsubscribe, unsubPending] = useActionState<ActionState, FormData>(unsubscribeAction, {});
  const [localError, setLocalError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState<"sub" | "unsub">("sub");
  const pendingUnsubRef = useRef<PushSubscription | null>(null);
  const handledUnsubRef = useRef(unsubState);

  useEffect(() => {
    if (unsubState === handledUnsubRef.current) return;
    handledUnsubRef.current = unsubState;
    const pendingSub = pendingUnsubRef.current;
    pendingUnsubRef.current = null;
    if (!unsubState.error && pendingSub) {
      // Remove do PushManager apenas após o servidor confirmar exclusão para não deixar assinatura órfã no banco.
      void pendingSub.unsubscribe().catch(() => false);
    }
  }, [unsubState]);

  async function activate() {
    setLocalError(null);
    setLast("sub");
    if (!vapidPublicKey) return;
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
      setLocalError(UNSUPPORTED);
      return;
    }
    setBusy(true);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setLocalError(DENIED);
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(vapidPublicKey) });
      const data = new FormData();
      data.set("subscription", JSON.stringify(sub.toJSON()));
      startTransition(() => subscribe(data));
    } catch {
      setLocalError("Não foi possível ativar os avisos neste aparelho. Tente de novo.");
    } finally {
      setBusy(false);
    }
  }

  async function deactivate() {
    setLocalError(null);
    setLast("unsub");
    setBusy(true);
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (!sub) {
        setLocalError("Este aparelho não tem avisos ativos.");
        return;
      }
      pendingUnsubRef.current = sub;
      const data = new FormData();
      data.set("endpoint", sub.endpoint);
      startTransition(() => unsubscribe(data));
    } catch {
      setLocalError("Não foi possível desativar os avisos neste aparelho. Tente de novo.");
    } finally {
      setBusy(false);
    }
  }

  const deviceState = last === "unsub" ? unsubState : subState;
  const working = busy || subPending || unsubPending;

  return (
    <div className="grid gap-6">
      <Card>
        <CardHeader>
          <h2 className="ui-card-title">Este aparelho</h2>
        </CardHeader>
        <CardContent className="grid gap-3">
          <p className="text-sm text-[var(--muted)]">
            {devices > 0 ? `Avisos ativos em ${devices} ${devices === 1 ? "aparelho" : "aparelhos"}.` : "Nenhum aparelho com avisos ativos."}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button disabled={working} onClick={activate} type="button" variant="primary">Ativar neste aparelho</Button>
            <Button disabled={working} onClick={deactivate} type="button" variant="outline">Desativar neste aparelho</Button>
          </div>
          {localError ? <FieldError id="avisos-device-error">{localError}</FieldError> : null}
          {deviceState.error ? <FieldError id="avisos-device-server-error">{deviceState.error}</FieldError> : null}
          {/* Status regions stay mounted (absolute while empty, so no grid gap) so the text change is announced. */}
          <p className="text-sm text-[var(--muted)] empty:absolute" role="status">{deviceState.success}</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <h2 className="ui-card-title">Quando avisar</h2>
        </CardHeader>
        <CardContent>
          <form action={savePrefs} className="grid gap-3" onSubmit={keepFieldsOnSubmit(savePrefs)}>
            <label className="flex items-center gap-2 text-sm font-semibold">
              <input defaultChecked={enabled} name="enabled" type="checkbox" />
              Receber avisos de contas a pagar
            </label>
            <div className="grid gap-1.5">
              <FieldLabel htmlFor="avisos-days">Antecedência</FieldLabel>
              <select defaultValue={String(daysBefore)} id="avisos-days" name="daysBefore">
                {DAY_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                {DAY_OPTIONS.some((o) => o.value === daysBefore) ? null : <option value={daysBefore}>{daysBefore} dias antes</option>}
              </select>
            </div>
            {prefsState.error ? <FieldError id="avisos-prefs-error">{prefsState.error}</FieldError> : null}
            <p className="text-sm text-[var(--muted)] empty:absolute" role="status">{prefsState.success}</p>
            <Button disabled={prefsPending} type="submit" variant="primary">Salvar preferências</Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
