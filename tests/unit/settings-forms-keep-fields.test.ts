import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("formulários de criação mantêm os campos após erro", () => {
  it.each(["src/modules/transparency/public-link-settings.tsx", "src/modules/sharing/share-settings.tsx"])("%s usa keepFieldsOnSubmit", (file) => {
    expect(readFileSync(file, "utf8")).toContain("onSubmit={keepFieldsOnSubmit(create)}");
  });
});
