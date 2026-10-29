import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  dismissPwaInstall,
  isIosSafari,
  isPwaInstallDismissed,
  PWA_DISMISS_MS,
} from "@/modules/pwa/runtime";

describe("PWA Install Runtime", () => {
  let mockStorage: Record<string, string> = {};

  beforeEach(() => {
    vi.restoreAllMocks();
    mockStorage = {};
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => mockStorage[key] ?? null,
      setItem: (key: string, val: string) => { mockStorage[key] = String(val); },
      removeItem: (key: string) => { delete mockStorage[key]; },
      clear: () => { mockStorage = {}; },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    mockStorage = {};
  });

  it("isIosSafari detecta iPhone no Safari em modo navegador", () => {
    vi.stubGlobal("window", {
      matchMedia: vi.fn().mockReturnValue({ matches: false }),
      localStorage: {
        getItem: (key: string) => mockStorage[key] ?? null,
        setItem: (key: string, val: string) => { mockStorage[key] = String(val); },
      },
    });
    vi.stubGlobal("navigator", {
      userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
      platform: "iPhone",
      standalone: false,
    });

    expect(isIosSafari()).toBe(true);
  });

  it("isIosSafari retorna false se estiver em modo standalone no iPhone", () => {
    vi.stubGlobal("window", {
      matchMedia: vi.fn().mockImplementation((query: string) => ({
        matches: query.includes("display-mode: standalone"),
      })),
      localStorage: {
        getItem: (key: string) => mockStorage[key] ?? null,
        setItem: (key: string, val: string) => { mockStorage[key] = String(val); },
      },
    });
    vi.stubGlobal("navigator", {
      userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15",
      platform: "iPhone",
      standalone: true,
    });

    expect(isIosSafari()).toBe(false);
  });

  it("isIosSafari retorna false no Android ou Desktop", () => {
    vi.stubGlobal("window", {
      matchMedia: vi.fn().mockReturnValue({ matches: false }),
      localStorage: {
        getItem: (key: string) => mockStorage[key] ?? null,
        setItem: (key: string, val: string) => { mockStorage[key] = String(val); },
      },
    });
    vi.stubGlobal("navigator", {
      userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36",
      platform: "Linux armv8l",
    });

    expect(isIosSafari()).toBe(false);
  });

  it("isPwaInstallDismissed e dismissPwaInstall respeitam prazo de 30 dias", () => {
    vi.stubGlobal("window", {
      matchMedia: vi.fn().mockReturnValue({ matches: false }),
      localStorage: {
        getItem: (key: string) => mockStorage[key] ?? null,
        setItem: (key: string, val: string) => { mockStorage[key] = String(val); },
      },
    });

    const now = 1000000;
    expect(isPwaInstallDismissed(now)).toBe(false);

    dismissPwaInstall(now);
    expect(isPwaInstallDismissed(now)).toBe(true);
    expect(isPwaInstallDismissed(now + PWA_DISMISS_MS - 1)).toBe(true);
    expect(isPwaInstallDismissed(now + PWA_DISMISS_MS + 1)).toBe(false);
  });

  it("isPwaInstallDismissed retorna true se estiver em modo standalone", () => {
    vi.stubGlobal("window", {
      matchMedia: vi.fn().mockImplementation((query: string) => ({
        matches: query.includes("display-mode: standalone"),
      })),
      localStorage: {
        getItem: (key: string) => mockStorage[key] ?? null,
        setItem: (key: string, val: string) => { mockStorage[key] = String(val); },
      },
    });
    expect(isPwaInstallDismissed()).toBe(true);
  });
});
