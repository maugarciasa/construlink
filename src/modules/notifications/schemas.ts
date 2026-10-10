import { z } from "zod";

// Known Web Push services only: the server POSTs to this URL, so any host would be an SSRF vector.
const PUSH_HOSTS = ["fcm.googleapis.com", "web.push.apple.com"];
const PUSH_HOST_SUFFIXES = [".push.services.mozilla.com", ".notify.windows.com", ".push.apple.com"];

export function isPushServiceUrl(endpoint: string) {
  const url = URL.parse(endpoint);
  if (!url) return false;
  const host = url.hostname;
  return url.port === "" && (PUSH_HOSTS.includes(host) || PUSH_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix)));
}

export const subscriptionSchema = z.object({
  endpoint: z.url({ protocol: /^https$/ }).max(2000),
  keys: z.object({ p256dh: z.string().min(20).max(200), auth: z.string().min(8).max(100) }),
}).refine((value) => isPushServiceUrl(value.endpoint), { message: "Serviço de push desconhecido", path: ["endpoint"] });
export const prefsSchema = z.object({
  enabled: z.boolean(),
  daysBefore: z.number().int().min(0).max(14),
});
export type SubscriptionInput = z.infer<typeof subscriptionSchema>;
export type PrefsInput = z.infer<typeof prefsSchema>;
