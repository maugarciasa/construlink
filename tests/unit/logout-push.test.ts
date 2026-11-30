import { afterEach, beforeEach, expect, it, vi } from "vitest";
const h = vi.hoisted(() => ({ signOut: vi.fn(), error: vi.fn(), clear: vi.fn(), redirect: vi.fn() }));
vi.mock("react", async () => ({ ...await vi.importActual("react"), useState: () => ["", h.error] }));
vi.mock("@/lib/supabase/client", () => ({ createSupabaseBrowserClient: () => ({ auth: { signOut: h.signOut } }) }));
vi.mock("@/modules/expenses/draft-user", () => ({ useDraftUser: () => "user" }));
vi.mock("@/modules/expenses/offline-queue", () => ({ listDrafts: async () => [], clearDrafts: async () => undefined }));
vi.mock("@/modules/pwa/runtime", () => ({ clearPwaShellCache: h.clear }));
import { LogoutButton } from "@/modules/auth/logout-button";
async function logout() {
  const component = LogoutButton();
  const dialog = component.props.children[1];
  await dialog.props.trigger(() => undefined).props.onClick();
}
beforeEach(() => {
  vi.clearAllMocks();
  h.signOut.mockResolvedValue({ error: null });
  h.clear.mockResolvedValue(undefined);
  vi.stubGlobal("window", { location: { assign: h.redirect } });
});
afterEach(() => vi.unstubAllGlobals());
it("unsubscribes this device before ending its session", async () => {
  const events: string[] = [];
  const unsubscribe = async () => { events.push("unsubscribe"); return true; };
  vi.stubGlobal("navigator", { serviceWorker: { getRegistration: async () => ({ getNotifications: async () => [], pushManager: { getSubscription: async () => ({ unsubscribe }) } }) } });
  h.signOut.mockImplementation(async () => { events.push("signOut"); return { error: null }; });
  await logout();
  expect(events).toEqual(["unsubscribe", "signOut"]);
  expect(h.redirect).toHaveBeenCalledWith("/entrar");
});
it("does not claim logout completed while push removal failed", async () => {
  vi.stubGlobal("navigator", { serviceWorker: { getRegistration: async () => ({ pushManager: { getSubscription: async () => ({ unsubscribe: async () => false }) } }) } });
  await logout();
  expect(h.signOut).not.toHaveBeenCalled();
  expect(h.redirect).not.toHaveBeenCalled();
  expect(h.error).toHaveBeenCalledWith(expect.stringContaining("avisos"));
});
it("closes already visible notifications when leaving the device", async () => {
  let visible = true;
  vi.stubGlobal("navigator", { serviceWorker: { getRegistration: async () => ({
    pushManager: { getSubscription: async () => null },
    getNotifications: async () => [{ close: () => { visible = false; } }],
  }) } });
  await logout();
  expect(visible).toBe(false);
  expect(h.redirect).toHaveBeenCalledWith("/entrar");
});
it("reports browser push failures without silently leaving delivery enabled", async () => {
  vi.stubGlobal("navigator", { serviceWorker: { getRegistration: async () => { throw new Error("browser rejected"); } } });
  await logout();
  expect(h.signOut).not.toHaveBeenCalled();
  expect(h.error).toHaveBeenCalledWith(expect.stringContaining("avisos"));
});
it("logs out when service workers exist without notification APIs", async () => {
  vi.stubGlobal("navigator", { serviceWorker: { getRegistration: async () => ({}) } });
  await logout();
  expect(h.redirect).toHaveBeenCalledWith("/entrar");
});
it("logs out without waiting for a worker on unsupported devices", async () => {
  vi.stubGlobal("navigator", {});
  await logout();
  expect(h.redirect).toHaveBeenCalledWith("/entrar");
});
it("allows local logout on offline devices even when push unsubscribe and remote signOut fail", async () => {
  vi.stubGlobal("navigator", {
    onLine: false,
    serviceWorker: {
      getRegistration: async () => ({
        getNotifications: async () => [],
        pushManager: { getSubscription: async () => ({ unsubscribe: async () => false }) },
      }),
    },
  });
  h.signOut.mockResolvedValue({ error: { message: "network" } });
  await logout();
  expect(h.signOut).toHaveBeenCalledWith({ scope: "local" });
  expect(h.redirect).toHaveBeenCalledWith("/entrar");
});
