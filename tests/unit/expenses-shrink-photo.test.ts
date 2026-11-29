import { afterEach, describe, expect, it, vi } from "vitest";

import { fitWithin, shrinkPhoto } from "@/modules/expenses/shrink-photo";

afterEach(() => vi.unstubAllGlobals());

describe("receipt photo shrinking", () => {
  it.each(["no-context", "draw-throws", "success"])("closes the decoded bitmap on %s", async (path) => {
    const close = vi.fn();
    vi.stubGlobal("createImageBitmap", async () => ({ width: 4000, height: 3000, close }));
    const context = { fillStyle: "", fillRect: vi.fn(), drawImage: () => { if (path === "draw-throws") throw new Error("draw failed"); } };
    vi.stubGlobal("document", { createElement: () => ({
      getContext: () => path === "no-context" ? null : context,
      toBlob: (done: (blob: Blob) => void) => done(new Blob(["jpeg"], { type: "image/jpeg" })),
    }) });
    const original = new File([new Uint8Array(2 * 1024 * 1024)], "photo.png", { type: "image/png" });
    const result = await shrinkPhoto(original);
    expect(close).toHaveBeenCalledTimes(1);
    if (path === "success") { expect(result.type).toBe("image/jpeg"); expect(result.size).toBeLessThan(original.size); }
    else expect(result).toBe(original);
  });
  it("fits the long side within the limit and keeps the proportion", () => {
    expect(fitWithin(4000, 3000)).toEqual({ width: 2048, height: 1536 });
    expect(fitWithin(3000, 4000)).toEqual({ width: 1536, height: 2048 });
    expect(fitWithin(1200, 900)).toEqual({ width: 1200, height: 900 });
  });

  it("keeps PDFs and small photos untouched", async () => {
    const pdf = new File([new Uint8Array(2 * 1024 * 1024)], "nota.pdf", { type: "application/pdf" });
    const small = new File([new Uint8Array(10)], "nota.png", { type: "image/png" });
    expect(await shrinkPhoto(pdf)).toBe(pdf);
    expect(await shrinkPhoto(small)).toBe(small);
  });

  it("converts unsupported image MIME types (like small HEIC) to JPEG", async () => {
    const close = vi.fn();
    vi.stubGlobal("createImageBitmap", async () => ({ width: 800, height: 600, close }));
    const context = { fillStyle: "", fillRect: vi.fn(), drawImage: vi.fn() };
    vi.stubGlobal("document", {
      createElement: () => ({
        getContext: () => context,
        toBlob: (done: (blob: Blob) => void) => done(new Blob([new Uint8Array(500)], { type: "image/jpeg" })),
      }),
    });
    const heic = new File([new Uint8Array(100)], "nota.heic", { type: "image/heic" });
    const converted = await shrinkPhoto(heic);
    expect(converted.type).toBe("image/jpeg");
    expect(converted.name).toBe("nota.jpg");
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("falls back to the original when the browser cannot decode it", async () => {
    // Node has no createImageBitmap: the failure path must return the file, never throw.
    const big = new File([new Uint8Array(2 * 1024 * 1024)], "nota.jpg", { type: "image/jpeg" });
    expect(await shrinkPhoto(big)).toBe(big);
  });
});
