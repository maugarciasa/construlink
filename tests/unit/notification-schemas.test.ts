import { expect, it } from "vitest";
import { prefsSchema, subscriptionSchema } from "@/modules/notifications/schemas";
it("recusa endpoint http e chaves curtas", () => {
  const keys = { p256dh: "a".repeat(30), auth: "b".repeat(12) };
  expect(subscriptionSchema.safeParse({ endpoint: "https://push.example/x", keys }).success).toBe(true);
  expect(subscriptionSchema.safeParse({ endpoint: "http://push.example/x", keys }).success).toBe(false);
  expect(subscriptionSchema.safeParse({ endpoint: "https://push.example/x", keys: { p256dh: "x", auth: "y" } }).success).toBe(false);
});
it("antecedência de 0 a 14 dias inteiros", () => {
  expect(prefsSchema.safeParse({ enabled: true, daysBefore: 3 }).success).toBe(true);
  expect(prefsSchema.safeParse({ enabled: true, daysBefore: 15 }).success).toBe(false);
  expect(prefsSchema.safeParse({ enabled: true, daysBefore: 1.5 }).success).toBe(false);
});
