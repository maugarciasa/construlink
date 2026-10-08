import { describe, expect, it } from "vitest";
import { safeNextPath } from "@/lib/safe-next-path";

const origin = "https://app.example";

describe("safeNextPath", () => {
  it.each([
    "/.//evil.example",
    "/%2e//evil.example",
    "/%2e%2e//evil.example",
    "/a/..//evil.example",
    "/\\evil.example",
    "/%5cevil.example",
    "/%5Cevil.example",
    "/\t/evil.example",
    "/\n/evil.example",
    "//evil.example",
    "https://evil.example",
    "javascript:alert(1)",
    "obras",
    "",
    null,
    undefined,
  ])("recusa %j", (value) => {
    expect(safeNextPath(value, origin)).toBe("/obras");
  });

  it("mantém caminhos internos e a query", () => {
    expect(safeNextPath("/convite/3f1c2b8e-6a4d-4c3b-9e2f-1a2b3c4d5e6f", origin)).toBe("/convite/3f1c2b8e-6a4d-4c3b-9e2f-1a2b3c4d5e6f");
    expect(safeNextPath("/obras/x?a=1", origin)).toBe("/obras/x?a=1");
    expect(safeNextPath("/obras/nova", origin)).toBe("/obras/nova");
  });
});
