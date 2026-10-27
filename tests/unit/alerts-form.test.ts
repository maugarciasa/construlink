import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ last: "sub" as "sub" | "unsub", states: new Map<unknown, unknown>() }));
vi.mock("react", async () => ({
  ...(await vi.importActual<typeof import("react")>("react")),
  useState: (initial: unknown) => (initial === "sub" ? [h.last, vi.fn()] : [initial, vi.fn()]),
  useActionState: (action: unknown) => [h.states.get(action) ?? {}, vi.fn(), false],
}));
vi.mock("@/modules/notifications/actions", () => ({ savePrefsAction: "prefs", subscribeAction: "sub", unsubscribeAction: "unsub" }));
import { AlertsForm } from "@/modules/notifications/alerts-form";

const props = { vapidPublicKey: null, enabled: true, daysBefore: 1, devices: 1 };
beforeEach(() => {
  h.states.clear();
  h.states.set("sub", { success: "Avisos ativados neste aparelho." });
  h.states.set("unsub", { success: "Avisos desativados neste aparelho." });
});

describe("AlertsForm: status do aparelho", () => {
  it("mostra o resultado de ativar quando a última ação foi ativar", () => {
    h.last = "sub";
    const html = renderToStaticMarkup(React.createElement(AlertsForm, props));
    expect(html).toContain("Avisos ativados neste aparelho.");
    expect(html).not.toContain("Avisos desativados neste aparelho.");
  });
  it("mostra o resultado de desativar quando a última ação foi desativar", () => {
    h.last = "unsub";
    const html = renderToStaticMarkup(React.createElement(AlertsForm, props));
    expect(html).toContain("Avisos desativados neste aparelho.");
    expect(html).not.toContain("Avisos ativados neste aparelho.");
  });
});
