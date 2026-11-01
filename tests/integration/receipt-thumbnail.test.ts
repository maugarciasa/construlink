import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createScenario, type Scenario } from "../helpers/scenario";
import { saveExpense } from "@/modules/expenses/service";
import { attachReceipt, deleteExpenseWithReceipts, removeReceipt } from "@/modules/expenses/receipts";
import { listWorkReceipts } from "@/modules/expenses/receipt-gallery";

const fakePng = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

describe("receipt thumbnails", () => {
  let s: Scenario;
  let photo: Uint8Array;

  async function newExpense(description: string) {
    const e = await saveExpense(s.userA.client, s.userA.id, { workId: s.workA, categoryId: s.categoryA, occurredOn: "2026-10-08", amountCents: 1000, description });
    if (!e.ok) throw new Error("setup");
    return e.data.id;
  }
  const objects = async (expenseId: string) =>
    ((await s.userA.client.storage.from("receipts").list(`${s.userA.id}/${expenseId}`)).data ?? []).map((o) => o.name).sort();

  beforeAll(async () => {
    s = await createScenario();
    // impeccable-disable-next-line design-system-color: fixture de teste para imagem sintetizada
    photo = new Uint8Array(await sharp({ create: { width: 1600, height: 1200, channels: 3, background: "#3060a0" } }).jpeg().toBuffer());
  });
  afterAll(async () => {
    await s?.cleanup();
  });

  it("a photo gets a small WebP thumbnail that the gallery shows, while the tile still opens the original", async () => {
    const expenseId = await newExpense("Foto com miniatura");
    const attached = await attachReceipt(s.userA.client, s.userA.id, expenseId, { bytes: photo, mimeType: "image/jpeg" });
    if (!attached.ok) throw new Error(attached.error);
    expect(await objects(expenseId)).toEqual([`${attached.data.id}.jpg`, `${attached.data.id}.jpg.thumb.webp`]);

    const item = (await listWorkReceipts(s.userA.client, s.workA, { q: "Foto com miniatura" })).items[0];
    expect(item.thumbUrl).not.toBe(item.url);
    const thumb = await fetch(item.thumbUrl);
    expect(thumb.ok).toBe(true);
    const meta = await sharp(new Uint8Array(await thumb.arrayBuffer())).metadata();
    expect(meta).toMatchObject({ format: "webp", width: 533, height: 400 });
    expect((await fetch(item.url)).ok).toBe(true);
  });

  it("without a thumbnail (old receipt or unreadable image) the gallery falls back to the original", async () => {
    const expenseId = await newExpense("Sem miniatura");
    const attached = await attachReceipt(s.userA.client, s.userA.id, expenseId, { bytes: fakePng, mimeType: "image/png" });
    if (!attached.ok) throw new Error(attached.error);
    expect(await objects(expenseId)).toEqual([`${attached.data.id}.png`]);
    const gallery = await listWorkReceipts(s.userA.client, s.workA, { q: "Sem miniatura" });
    expect(gallery.failed).toBe(false);
    expect(gallery.items[0].thumbUrl).toBe(gallery.items[0].url);
  });

  it("removing a receipt or its expense also removes the thumbnail", async () => {
    const one = await newExpense("Remover nota");
    const attached = await attachReceipt(s.userA.client, s.userA.id, one, { bytes: photo, mimeType: "image/jpeg" });
    if (!attached.ok) throw new Error(attached.error);
    expect((await removeReceipt(s.userA.client, attached.data.id)).ok).toBe(true);
    expect(await objects(one)).toEqual([]);

    const two = await newExpense("Remover despesa");
    expect((await attachReceipt(s.userA.client, s.userA.id, two, { bytes: photo, mimeType: "image/jpeg" })).ok).toBe(true);
    expect((await deleteExpenseWithReceipts(s.userA.client, two)).ok).toBe(true);
    expect(await objects(two)).toEqual([]);
  });
});
