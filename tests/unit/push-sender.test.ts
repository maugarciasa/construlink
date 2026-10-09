import { beforeEach, describe, expect, it, vi } from "vitest";

const sendNotification = vi.fn();
vi.mock("web-push", () => ({ default: { setVapidDetails: vi.fn(), sendNotification: (...args: unknown[]) => sendNotification(...args) } }));

import { createWebPushSender } from "@/modules/notifications/push-sender";

const endpoint = { endpoint: "https://push.example/1", p256dh: "a".repeat(30), auth: "b".repeat(12) };
const payload = { title: "t", body: "b", url: "/obras", tag: "x" };
const send = createWebPushSender({ publicKey: "pub", privateKey: "priv", subject: "mailto:a@example.test" });

describe("createWebPushSender", () => {
  beforeEach(() => sendNotification.mockReset());

  it("sucesso vira sent", async () => {
    sendNotification.mockResolvedValue({});
    expect(await send(endpoint, payload)).toBe("sent");
  });
  it("404 e 410 viram gone", async () => {
    for (const statusCode of [404, 410]) {
      sendNotification.mockImplementationOnce(async () => { throw Object.assign(new Error("x"), { statusCode }); });
      expect(await send(endpoint, payload)).toBe("gone");
    }
  });
  it("500 e timeout viram failed", async () => {
    sendNotification.mockImplementationOnce(async () => { throw Object.assign(new Error("x"), { statusCode: 500 }); });
    expect(await send(endpoint, payload)).toBe("failed");
    sendNotification.mockImplementationOnce(async () => { throw new Error("timeout"); });
    expect(await send(endpoint, payload)).toBe("failed");
  });
});
