import "server-only";

import webpush from "web-push";
import type { PushSender } from "./run";

export function createWebPushSender(config: { publicKey: string; privateKey: string; subject: string }): PushSender {
  webpush.setVapidDetails(config.subject, config.publicKey, config.privateKey);
  return async (endpoint, payload) => {
    try {
      await webpush.sendNotification(
        { endpoint: endpoint.endpoint, keys: { p256dh: endpoint.p256dh, auth: endpoint.auth } },
        JSON.stringify(payload),
        { TTL: 60 * 60 * 12, urgency: "normal", timeout: 10_000 },
      );
      return "sent";
    } catch (error) {
      const status = (error as { statusCode?: number }).statusCode;
      return status === 404 || status === 410 ? "gone" : "failed";
    }
  };
}
