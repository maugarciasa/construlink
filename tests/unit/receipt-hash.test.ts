import { expect, it } from "vitest";
import { sha256Hex } from "@/modules/expenses/receipts";

it("sha256 hex de bytes", () => {
  expect(sha256Hex(new TextEncoder().encode("abc"))).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
});
