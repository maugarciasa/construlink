import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { makeThumbnail, thumbnailPath } from "@/modules/expenses/receipt-thumbnail";

const photo = (width: number, height: number) =>
  // impeccable-disable-next-line design-system-color: fixture de teste para imagem sintetizada
  sharp({ create: { width, height, channels: 3, background: "#c04020" } }).jpeg().toBuffer();

describe("makeThumbnail", () => {
  it("shrinks a photo to WebP with the short side at 400px, enough for a 200px tile on a 2x screen", async () => {
    const thumb = await makeThumbnail(new Uint8Array(await photo(2048, 1536)), "image/jpeg");
    const meta = await sharp(thumb!).metadata();
    expect(meta).toMatchObject({ format: "webp", width: 533, height: 400 });
  });

  it("never enlarges a small photo", async () => {
    const meta = await sharp((await makeThumbnail(new Uint8Array(await photo(300, 200)), "image/png"))!).metadata();
    expect(meta).toMatchObject({ width: 300, height: 200 });
  });

  it("returns null for PDFs and unreadable bytes instead of failing the upload", async () => {
    expect(await makeThumbnail(new Uint8Array([1, 2, 3]), "application/pdf")).toBeNull();
    expect(await makeThumbnail(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]), "image/png")).toBeNull();
  });
});

it("stores the thumbnail next to the original, in the same folder the storage policies check", () => {
  expect(thumbnailPath("owner/expense/id.jpg")).toBe("owner/expense/id.jpg.thumb.webp");
});
