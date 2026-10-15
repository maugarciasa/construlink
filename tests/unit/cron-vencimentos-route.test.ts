import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const runDueAlerts = vi.fn();
vi.mock("@/modules/notifications/run", () => ({ runDueAlerts: (...args: unknown[]) => runDueAlerts(...args) }));
vi.mock("@/modules/notifications/push-sender", () => ({ createWebPushSender: vi.fn(() => vi.fn()) }));
vi.mock("@/lib/supabase/anon", () => ({ createAnonClient: vi.fn(() => ({})) }));
vi.mock("@/lib/log", () => ({ logActionError: vi.fn() }));

import * as route from "@/app/api/cron/vencimentos/route";

const JOB_PASS_FIXTURE = "fixture-".repeat(4);
const call = (authorization?: string) =>
  route.POST(new Request("http://localhost/api/cron/vencimentos", { method: "POST", headers: authorization ? { authorization } : {} }));

describe("POST /api/cron/vencimentos", () => {
  beforeEach(() => {
    runDueAlerts.mockReset();
    vi.stubEnv("CRON_SECRET", JOB_PASS_FIXTURE);
    vi.stubEnv("VAPID_PUBLIC_KEY", "pub");
    vi.stubEnv("VAPID_PRIVATE_KEY", "priv");
    vi.stubEnv("VAPID_SUBJECT", "mailto:a@example.test");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("503 sem configuração", async () => {
    vi.stubEnv("CRON_SECRET", "");
    const unconfigured = await call(`Bearer ${JOB_PASS_FIXTURE}`);
    expect(unconfigured.status).toBe(503);
    expect(unconfigured.headers.get("cache-control")).toBe("no-store");
    expect(runDueAlerts).not.toHaveBeenCalled();
  });
  it("503 com segredo menor que 16 caracteres, que o banco recusaria", async () => {
    vi.stubEnv("CRON_SECRET", "curto-demais-15");
    const response = await call("Bearer curto-demais-15");
    expect(response.status).toBe(503);
    expect(runDueAlerts).not.toHaveBeenCalled();
  });
  it("401 sem cabeçalho, com segredo errado e com tamanho diferente", async () => {
    for (const header of [undefined, `Bearer ${"x".repeat(JOB_PASS_FIXTURE.length)}`, "Bearer curto", `Basic ${JOB_PASS_FIXTURE}`]) {
      const denied = await call(header);
      expect(denied.status).toBe(401);
      expect(denied.headers.get("cache-control")).toBe("no-store");
    }
    expect(runDueAlerts).not.toHaveBeenCalled();
  });
  it("200 com o segredo certo e repassa o segredo ao serviço", async () => {
    runDueAlerts.mockResolvedValue({ groups: 1, sent: 1, gone: 0, failed: 0 });
    const response = await call(`Bearer ${JOB_PASS_FIXTURE}`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ groups: 1, sent: 1, gone: 0, failed: 0 });
    expect(runDueAlerts.mock.calls[0][1]).toBe(JOB_PASS_FIXTURE);
  });
  it("500 genérico quando o serviço falha, sem vazar detalhes", async () => {
    runDueAlerts.mockRejectedValue(new Error(`boom ${JOB_PASS_FIXTURE}`));
    const response = await call(`Bearer ${JOB_PASS_FIXTURE}`);
    expect(response.status).toBe(500);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(JSON.stringify(await response.json())).not.toContain(JOB_PASS_FIXTURE);
  });
  it("não expõe GET", () => {
    expect("GET" in route).toBe(false);
  });
});
