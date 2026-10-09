import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const runDueAlerts = vi.fn();
vi.mock("@/modules/notifications/run", () => ({ runDueAlerts: (...args: unknown[]) => runDueAlerts(...args) }));
vi.mock("@/modules/notifications/push-sender", () => ({ createWebPushSender: vi.fn(() => vi.fn()) }));
vi.mock("@/lib/supabase/anon", () => ({ createAnonClient: vi.fn(() => ({})) }));
vi.mock("@/lib/log", () => ({ logActionError: vi.fn() }));

import * as route from "@/app/api/cron/vencimentos/route";

const SECRET = "segredo-do-cron-1234567890";
const call = (authorization?: string) =>
  route.POST(new Request("http://localhost/api/cron/vencimentos", { method: "POST", headers: authorization ? { authorization } : {} }));

describe("POST /api/cron/vencimentos", () => {
  beforeEach(() => {
    runDueAlerts.mockReset();
    vi.stubEnv("CRON_SECRET", SECRET);
    vi.stubEnv("VAPID_PUBLIC_KEY", "pub");
    vi.stubEnv("VAPID_PRIVATE_KEY", "priv");
    vi.stubEnv("VAPID_SUBJECT", "mailto:a@example.test");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("503 sem configuração", async () => {
    vi.stubEnv("CRON_SECRET", "");
    expect((await call(`Bearer ${SECRET}`)).status).toBe(503);
    expect(runDueAlerts).not.toHaveBeenCalled();
  });
  it("401 sem cabeçalho, com segredo errado e com tamanho diferente", async () => {
    for (const header of [undefined, `Bearer ${"x".repeat(SECRET.length)}`, "Bearer curto", `Basic ${SECRET}`]) {
      expect((await call(header)).status).toBe(401);
    }
    expect(runDueAlerts).not.toHaveBeenCalled();
  });
  it("200 com o segredo certo e repassa o segredo ao serviço", async () => {
    runDueAlerts.mockResolvedValue({ groups: 1, sent: 1, gone: 0, failed: 0 });
    const response = await call(`Bearer ${SECRET}`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ groups: 1, sent: 1, gone: 0, failed: 0 });
    expect(runDueAlerts.mock.calls[0][1]).toBe(SECRET);
  });
  it("500 genérico quando o serviço falha, sem vazar detalhes", async () => {
    runDueAlerts.mockRejectedValue(new Error(`boom ${SECRET}`));
    const response = await call(`Bearer ${SECRET}`);
    expect(response.status).toBe(500);
    expect(JSON.stringify(await response.json())).not.toContain(SECRET);
  });
  it("não expõe GET", () => {
    expect("GET" in route).toBe(false);
  });
});
