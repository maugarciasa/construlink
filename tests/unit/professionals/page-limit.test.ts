import { describe, expect, it } from "vitest";
import { DEFAULT_PROFESSIONAL_PAGE_LIMIT, parseProfessionalPageLimit } from "../../../src/modules/professionals/queries";

describe("professional page limit", () => {
  it("accepts only the offered limits", () => {
    expect(parseProfessionalPageLimit("25")).toBe(25);
    expect(parseProfessionalPageLimit("100")).toBe(100);
  });

  it("falls back to the default for anything else", () => {
    for (const value of [undefined, "", "0", "101", "abc", "50.5"]) {
      expect(parseProfessionalPageLimit(value)).toBe(DEFAULT_PROFESSIONAL_PAGE_LIMIT);
    }
  });
});
