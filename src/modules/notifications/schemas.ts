import { z } from "zod";

export const subscriptionSchema = z.object({
  endpoint: z.url({ protocol: /^https$/ }).max(2000),
  keys: z.object({ p256dh: z.string().min(20).max(200), auth: z.string().min(8).max(100) }),
});
export const prefsSchema = z.object({
  enabled: z.boolean(),
  daysBefore: z.number().int().min(0).max(14),
});
export type SubscriptionInput = z.infer<typeof subscriptionSchema>;
export type PrefsInput = z.infer<typeof prefsSchema>;
