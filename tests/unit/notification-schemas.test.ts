import { expect, it } from "vitest";
import { prefsSchema, subscriptionSchema } from "@/modules/notifications/schemas";
it("recusa endpoint http e chaves curtas", () => {
  const keys = { p256dh: "a".repeat(30), auth: "b".repeat(12) };
  expect(subscriptionSchema.safeParse({ endpoint: "https://fcm.googleapis.com/fcm/send/x", keys }).success).toBe(true);
  expect(subscriptionSchema.safeParse({ endpoint: "http://fcm.googleapis.com/fcm/send/x", keys }).success).toBe(false);
  expect(subscriptionSchema.safeParse({ endpoint: "https://fcm.googleapis.com/fcm/send/x", keys: { p256dh: "x", auth: "y" } }).success).toBe(false);
});
it("só aceita endpoint de serviço de push conhecido", () => {
  const keys = { p256dh: "a".repeat(30), auth: "b".repeat(12) };
  const ok = (endpoint: string) => subscriptionSchema.safeParse({ endpoint, keys }).success;
  expect(ok("https://fcm.googleapis.com/fcm/send/abc")).toBe(true);
  expect(ok("https://updates.push.services.mozilla.com/wpush/v2/abc")).toBe(true);
  expect(ok("https://wns2-by3p.notify.windows.com/w/?token=abc")).toBe(true);
  expect(ok("https://web.push.apple.com/abc")).toBe(true);
  expect(ok("https://api.push.apple.com/abc")).toBe(true);
  expect(ok("https://push.example/x")).toBe(false);
  expect(ok("https://evilfcm.googleapis.com/x")).toBe(false);
  expect(ok("https://fcm.googleapis.com.attacker.com/x")).toBe(false);
  expect(ok("https://evilpush.apple.com/x")).toBe(false);
  expect(ok("https://notify.windows.com.evil.net/x")).toBe(false);
  expect(ok("https://fcm.googleapis.com:8443/x")).toBe(false);
  expect(ok("https://fcm.googleapis.com@169.254.169.254/x")).toBe(false);
  expect(ok("https://169.254.169.254/latest/meta-data")).toBe(false);
});
it("antecedência de 0 a 14 dias inteiros", () => {
  expect(prefsSchema.safeParse({ enabled: true, daysBefore: 3 }).success).toBe(true);
  expect(prefsSchema.safeParse({ enabled: true, daysBefore: 15 }).success).toBe(false);
  expect(prefsSchema.safeParse({ enabled: true, daysBefore: 1.5 }).success).toBe(false);
});
