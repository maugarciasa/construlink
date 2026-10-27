import { describe, expect, it, vi } from "vitest";
import { runDueAlerts, type PushSender } from "@/modules/notifications/run";

const row = (kind: string, endpoints: { endpoint: string; p256dh: string; auth: string }[]) => ({
  o_user_id: "u1", o_work_id: "11111111-1111-4111-8111-111111111111", o_work_name: "Casa", o_kind: kind,
  o_count: 2, o_total_cents: 5000, o_endpoints: endpoints, o_days_before: 3,
});
const ep = (n: number) => ({ endpoint: `https://fcm.googleapis.com/fcm/send/${n}`, p256dh: "a".repeat(30), auth: "b".repeat(12) });

function fakeDb(rows: unknown[]) {
  const rpc = vi.fn(async (name: string) => (name === "claim_due_alerts" ? { data: rows, error: null } : { data: 1, error: null }));
  return { db: { rpc } as never, rpc };
}

describe("runDueAlerts", () => {
  it("envia a cada aparelho e apaga os mortos", async () => {
    const { db, rpc } = fakeDb([row("hoje", [ep(1), ep(2)])]);
    const send = vi.fn(async (e: { endpoint: string }) => (e.endpoint.endsWith("/2") ? "gone" : "sent") as "sent" | "gone");
    const result = await runDueAlerts(db, "x".repeat(24), send);
    expect(result).toEqual({ groups: 1, sent: 1, gone: 1, failed: 0 });
    expect(rpc).toHaveBeenCalledWith("drop_dead_subscriptions", { p_secret: "x".repeat(24), p_endpoints: ["https://fcm.googleapis.com/fcm/send/2"] });
  });
  it("falha de envio não derruba o lote", async () => {
    const { db } = fakeDb([row("vencida", [ep(1)]), row("hoje", [ep(2)])]);
    const send = vi.fn(async (e: { endpoint: string }) => (e.endpoint.endsWith("/1") ? "failed" : "sent") as "failed" | "sent");
    expect(await runDueAlerts(db, "x".repeat(24), send)).toEqual({ groups: 2, sent: 1, gone: 0, failed: 1 });
  });
  it("erro em drop_dead_subscriptions é registrado e não derruba a execução", async () => {
    const rpc = vi.fn(async (name: string) =>
      name === "claim_due_alerts" ? { data: [row("hoje", [ep(1)])], error: null } : { data: null, error: { code: "42501", message: "x" } });
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const result = await runDueAlerts({ rpc } as never, "x".repeat(24), vi.fn(async () => "gone" as const));
    expect(result).toEqual({ groups: 1, sent: 0, gone: 1, failed: 0 });
    expect(log).toHaveBeenCalledTimes(1);
    log.mockRestore();
  });
  it("tipo de aviso desconhecido é registrado e pulado, sem envio", async () => {
    const { db } = fakeDb([row("outro", [ep(1)]), row("hoje", [ep(2)])]);
    const send = vi.fn(async () => "sent" as const);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await runDueAlerts(db, "x".repeat(24), send)).toEqual({ groups: 2, sent: 1, gone: 0, failed: 0 });
    expect(send).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledTimes(1);
    log.mockRestore();
  });
  it("erro em mark_due_alerts_sent é registrado e não derruba a execução", async () => {
    const withIds = { ...row("hoje", [ep(1)]), o_expense_ids: ["e1"] };
    const rpc = vi.fn(async (name: string) =>
      name === "claim_due_alerts" ? { data: [withIds], error: null } : name === "mark_due_alerts_sent" ? { data: null, error: { code: "42501", message: "x" } } : { data: 0, error: null });
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await runDueAlerts({ rpc } as never, "x".repeat(24), vi.fn(async () => "sent" as const))).toEqual({ groups: 1, sent: 1, gone: 0, failed: 0 });
    expect(log).toHaveBeenCalledTimes(1);
    log.mockRestore();
  });
  it("endpoint fora dos serviços de push conhecidos não recebe POST", async () => {
    const { db } = fakeDb([row("hoje", [{ ...ep(1), endpoint: "https://169.254.169.254/x" }, ep(2)])]);
    const send = vi.fn<PushSender>(async () => "sent");
    expect(await runDueAlerts(db, "x".repeat(24), send)).toEqual({ groups: 1, sent: 1, gone: 0, failed: 1 });
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0]![0]).toMatchObject({ endpoint: "https://fcm.googleapis.com/fcm/send/2" });
  });
  it("falha em todos os envios desmarca o aviso do dia; com um entregue não desmarca", async () => {
    const withIds = (kind: string, endpoints: { endpoint: string; p256dh: string; auth: string }[]) => ({ ...row(kind, endpoints), o_expense_ids: ["e1", "e2"] });
    const { db, rpc } = fakeDb([withIds("hoje", [ep(1)]), withIds("antes", [ep(2), ep(3)])]);
    const send = vi.fn(async (e: { endpoint: string }) => (e.endpoint.endsWith("/3") ? "sent" : "failed") as "sent" | "failed");
    expect(await runDueAlerts(db, "x".repeat(24), send)).toEqual({ groups: 2, sent: 1, gone: 0, failed: 2 });
    expect(rpc).toHaveBeenCalledWith("release_due_alerts", { p_secret: "x".repeat(24), p_expense_ids: ["e1", "e2"], p_kind: "hoje" });
    expect(rpc).not.toHaveBeenCalledWith("release_due_alerts", expect.objectContaining({ p_kind: "antes" }));
    expect(rpc).toHaveBeenCalledWith("mark_due_alerts_sent", { p_secret: "x".repeat(24), p_expense_ids: ["e1", "e2"], p_kind: "antes" });
    expect(rpc).not.toHaveBeenCalledWith("mark_due_alerts_sent", expect.objectContaining({ p_kind: "hoje" }));
  });
  it("sem nada a avisar, não chama drop_dead_subscriptions", async () => {
    const { db, rpc } = fakeDb([]);
    expect(await runDueAlerts(db, "x".repeat(24), vi.fn())).toEqual({ groups: 0, sent: 0, gone: 0, failed: 0 });
    expect(rpc).toHaveBeenCalledTimes(1);
  });
});
