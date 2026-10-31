import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createScenario, type Scenario } from "../helpers/scenario";
import { saveExpense, findDuplicateReceipt } from "@/modules/expenses/service";
import { attachReceipt, sha256Hex } from "@/modules/expenses/receipts";

const png1 = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const png2 = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 9, 8, 7]);

describe("receipt duplicates", () => {
  let s: Scenario;
  let expenseA1: string;

  beforeAll(async () => {
    s = await createScenario();
    const e = await saveExpense(s.userA.client, s.userA.id, {
      workId: s.workA,
      categoryId: s.categoryA,
      occurredOn: "2026-10-10",
      amountCents: 5000,
      description: "Cimento",
    });
    if (!e.ok) throw new Error("setup");
    expenseA1 = e.data.id;
  });

  afterAll(async () => {
    await s?.cleanup();
  });

  it("finds duplicate receipt within the same work and respects ignoreId", async () => {
    const attached = await attachReceipt(s.userA.client, s.userA.id, expenseA1, { bytes: png1, mimeType: "image/png" });
    expect(attached.ok).toBe(true);

    const hash1 = sha256Hex(png1);
    const hit = await findDuplicateReceipt(s.userA.client, s.workA, hash1);
    expect(hit).toEqual({ id: expenseA1, description: "Cimento" });

    // Ignore itself
    const ignored = await findDuplicateReceipt(s.userA.client, s.workA, hash1, expenseA1);
    expect(ignored).toBeNull();

    // Different bytes
    const diff = await findDuplicateReceipt(s.userA.client, s.workA, sha256Hex(png2));
    expect(diff).toBeNull();

    // Isolated from workB
    const otherWork = await findDuplicateReceipt(s.userB.client, s.workB, hash1);
    expect(otherWork).toBeNull();
  });
});
