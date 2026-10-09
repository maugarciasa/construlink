import { describe, expect, it } from "vitest";
import { MAX_RECEIPT_FILES } from "@/modules/expenses/receipt-limits";
import { photosError } from "@/modules/expenses/use-receipt-photos";

const photo = (bytes: number) => new File([new Uint8Array(bytes)], "nota.jpg", { type: "image/jpeg" });

describe("photosError", () => {
  it("accepts up to the file limit when the total fits in the request", () => {
    expect(photosError(Array.from({ length: MAX_RECEIPT_FILES }, () => photo(10)))).toBe("");
  });
  it("rejects one photo over the limit", () => {
    expect(photosError(Array.from({ length: MAX_RECEIPT_FILES + 1 }, () => photo(10)))).toBe(`Escolha no máximo ${MAX_RECEIPT_FILES} fotos.`);
  });
  it("rejects photos that together pass 15 MiB", () => {
    expect(photosError([photo(8 * 1024 * 1024), photo(8 * 1024 * 1024)])).toBe("As fotos juntas passam de 15 MiB. Escolha menos fotos.");
  });
});
