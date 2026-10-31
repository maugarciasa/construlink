import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  checkAppLiveVersion,
  dismissPwaUpdate,
  isPwaUpdateDismissed,
  PWA_UPDATE_DISMISS_MS,
} from "@/modules/pwa/runtime";
import { VERSAO } from "@/lib/versao";

describe("PWA Update Runtime", () => {
  let mockSession: Record<string, string> = {};

  beforeEach(() => {
    vi.restoreAllMocks();
    mockSession = {};
    vi.stubGlobal("sessionStorage", {
      getItem: (key: string) => mockSession[key] ?? null,
      setItem: (key: string, val: string) => { mockSession[key] = String(val); },
      removeItem: (key: string) => { delete mockSession[key]; },
      clear: () => { mockSession = {}; },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    mockSession = {};
  });

  it("isPwaUpdateDismissed e dismissPwaUpdate respeitam prazo de 1 hora por versão", () => {
    vi.stubGlobal("window", {
      sessionStorage: {
        getItem: (key: string) => mockSession[key] ?? null,
        setItem: (key: string, val: string) => { mockSession[key] = String(val); },
      },
    });

    const now = 1000000;
    expect(isPwaUpdateDismissed("1.29.0", now)).toBe(false);

    dismissPwaUpdate("1.29.0", now);
    expect(isPwaUpdateDismissed("1.29.0", now)).toBe(true);
    expect(isPwaUpdateDismissed("1.29.0", now + PWA_UPDATE_DISMISS_MS - 1)).toBe(true);
    expect(isPwaUpdateDismissed("1.29.0", now + PWA_UPDATE_DISMISS_MS + 1)).toBe(false);

    // Versão diferente não é afetada pela dispensa da versão anterior
    expect(isPwaUpdateDismissed("1.30.0", now)).toBe(false);
  });

  it("checkAppLiveVersion detecta nova versão quando x-versao é diferente", async () => {
    vi.stubGlobal("window", {});
    vi.stubGlobal("navigator", { onLine: true });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      headers: new Headers({ "x-versao": "9.99.0" }),
    }));

    const result = await checkAppLiveVersion();
    expect(result).toBe("9.99.0");
  });

  it("checkAppLiveVersion retorna null se a versão for idêntica ou se estiver offline", async () => {
    vi.stubGlobal("window", {});
    vi.stubGlobal("navigator", { onLine: true });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      headers: new Headers({ "x-versao": VERSAO }),
    }));

    const resultSame = await checkAppLiveVersion();
    expect(resultSame).toBeNull();

    vi.stubGlobal("navigator", { onLine: false });
    const resultOffline = await checkAppLiveVersion();
    expect(resultOffline).toBeNull();
  });
});
