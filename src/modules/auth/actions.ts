"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createRateLimiter } from "@/lib/rate-limit";
import { logActionError } from "@/lib/log";

const recoveryRateLimiter = createRateLimiter({
  windowMs: 15 * 60_000,
  maxRequests: 5,
});

export interface RecoveryActionState {
  sent?: boolean;
}

function recoveryRedirectUrl(): string {
  const configuredUrl = process.env.NEXT_PUBLIC_APP_URL;
  if (!configuredUrl) throw new Error("Application URL is not configured.");
  const base = new URL(configuredUrl);
  if (!['http:', 'https:'].includes(base.protocol)) throw new Error("Invalid application URL.");
  if (
    process.env.NODE_ENV === "production" &&
    base.protocol !== "https:" &&
    !["localhost", "127.0.0.1", "::1"].includes(base.hostname)
  ) {
    throw new Error("Password recovery requires HTTPS outside local development.");
  }
  const callback = new URL("/auth/callback", base);
  callback.searchParams.set("next", "/atualizar-senha");
  return callback.toString();
}

export async function requestPasswordRecoveryAction(
  _state: RecoveryActionState,
  formData: FormData,
): Promise<RecoveryActionState> {
  const email = z.string().trim().email().safeParse(formData.get("email"));
  if (email.success) {
    // Chave por origem, não por e-mail: com e-mail na chave, quem digitasse o e-mail alheio 5 vezes travava a recuperação dele.
    // O limite por e-mail fica com o próprio Supabase Auth.
    // O proxy (Traefik) acrescenta o endereço que viu ao fim; os valores anteriores vêm do cliente e podem ser forjados.
    const forwarded = (await headers()).get("x-forwarded-for")?.split(",").at(-1)?.trim();
    if (!recoveryRateLimiter.check(forwarded || "unknown").success) {
      return { sent: true };
    }
    try {
      const supabase = await createSupabaseServerClient();
      const { error } = await supabase.auth.resetPasswordForEmail(email.data, { redirectTo: recoveryRedirectUrl() });
      if (error) logActionError("requestPasswordRecoveryAction", error);
    } catch (error) {
      // The public response remains generic to avoid account enumeration; only the server log sees the failure.
      logActionError("requestPasswordRecoveryAction", error);
    }
  }
  return { sent: true };
}
