import { describe, expect, it } from "vitest";
import { fitWithin, shrinkPhoto } from "@/modules/expenses/shrink-photo";

describe("receipt photo shrinking", () => {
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

  it("falls back to the original when the browser cannot decode it", async () => {
    // Node has no createImageBitmap: the failure path must return the file, never throw.
    const big = new File([new Uint8Array(2 * 1024 * 1024)], "nota.jpg", { type: "image/jpeg" });
    expect(await shrinkPhoto(big)).toBe(big);
  });
});
