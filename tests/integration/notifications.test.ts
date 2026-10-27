import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createScenario, type Scenario } from "../helpers/scenario";
import { loadPrefs, removeSubscription, savePrefs, saveSubscription } from "@/modules/notifications/service";

describe("preferências e inscrições de aviso", () => {
  let s: Scenario;
  beforeAll(async () => { s = await createScenario(); });
  afterAll(async () => { await s?.cleanup(); });
  const keys = { p256dh: "a".repeat(30), auth: "b".repeat(12) };

  it("assina, reassina sem duplicar e remove", async () => {
    const sub = { endpoint: "https://fcm.googleapis.com/fcm/send/dev-1", keys };
    expect((await saveSubscription(s.userA.client, s.userA.id, sub)).ok).toBe(true);
    expect((await saveSubscription(s.userA.client, s.userA.id, sub)).ok).toBe(true);
    expect((await loadPrefs(s.userA.client)).devices).toBe(1);
    expect((await loadPrefs(s.userB.client)).devices).toBe(0);
    expect((await removeSubscription(s.userA.client, sub.endpoint)).ok).toBe(true);
    expect((await loadPrefs(s.userA.client)).devices).toBe(0);
  });

  it("aparelho compartilhado: quem inscreve por último fica com o endpoint", async () => {
    const sub = { endpoint: "https://fcm.googleapis.com/fcm/send/dev-compartilhado", keys };
    expect((await saveSubscription(s.userA.client, s.userA.id, sub)).ok).toBe(true);
    expect((await saveSubscription(s.userB.client, s.userB.id, sub)).ok).toBe(true);
    expect((await loadPrefs(s.userA.client)).devices).toBe(0);
    expect((await loadPrefs(s.userB.client)).devices).toBe(1);
    await removeSubscription(s.userB.client, sub.endpoint);
  });

  it("padrão 3 dias; salva e lê de volta; recusa 15", async () => {
    expect(await loadPrefs(s.userA.client)).toMatchObject({ enabled: true, daysBefore: 3 });
    expect((await savePrefs(s.userA.client, s.userA.id, { enabled: false, daysBefore: 1 })).ok).toBe(true);
    expect(await loadPrefs(s.userA.client)).toMatchObject({ enabled: false, daysBefore: 1 });
    expect((await savePrefs(s.userA.client, s.userA.id, { enabled: true, daysBefore: 15 })).ok).toBe(false);
  });
});
