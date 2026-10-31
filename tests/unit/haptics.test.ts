import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { triggerHaptic } from "@/lib/haptics";

describe("triggerHaptic", () => {
  const originalVibrate = navigator.vibrate;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    if (originalVibrate) {
      navigator.vibrate = originalVibrate;
    } else {
      // @ts-expect-error cleanup
      delete navigator.vibrate;
    }
  });

  it("chama navigator.vibrate com o padrão de vibração correto", () => {
    const vibrateMock = vi.fn().mockReturnValue(true);
    Object.defineProperty(navigator, "vibrate", {
      value: vibrateMock,
      configurable: true,
      writable: true,
    });

    expect(triggerHaptic("selection")).toBe(true);
    expect(vibrateMock).toHaveBeenCalledWith(10);

    expect(triggerHaptic("light")).toBe(true);
    expect(vibrateMock).toHaveBeenCalledWith(15);

    expect(triggerHaptic("success")).toBe(true);
    expect(vibrateMock).toHaveBeenCalledWith([20, 40, 20]);

    expect(triggerHaptic("warning")).toBe(true);
    expect(vibrateMock).toHaveBeenCalledWith([40, 60, 40]);
  });

  it("degrada graciosamente se navigator.vibrate não existir", () => {
    // @ts-expect-error simulate lack of support
    delete navigator.vibrate;
    expect(triggerHaptic("light")).toBe(false);
  });

  it("captura exceções de navigator.vibrate sem quebrar a execução", () => {
    Object.defineProperty(navigator, "vibrate", {
      value: vi.fn().mockImplementation(() => {
        throw new Error("SecurityError: blocked");
      }),
      configurable: true,
      writable: true,
    });
    expect(triggerHaptic("success")).toBe(false);
  });

  it("não vibra quando o usuário prefere movimento reduzido", () => {
    const vibrateMock = vi.fn().mockReturnValue(true);
    Object.defineProperty(navigator, "vibrate", {
      value: vibrateMock,
      configurable: true,
      writable: true,
    });
    vi.stubGlobal("window", {
      matchMedia: vi.fn().mockImplementation((query: string) => ({
        matches: query.includes("prefers-reduced-motion: reduce"),
        media: query,
      })),
    });

    try {
      expect(triggerHaptic("light")).toBe(false);
      expect(vibrateMock).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
