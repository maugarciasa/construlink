import { describe, expect, it } from "vitest";
import { VERSAO } from "@/lib/versao";

describe("VERSAO", () => {
  it("segue o formato SemVer (MAJOR.MINOR.PATCH)", () => {
    expect(VERSAO).toMatch(/^\d+\.\d+\.\d+$/);
  });
});
