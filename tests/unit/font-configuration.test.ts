import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

describe("Font configuration", () => {
  it("utiliza next/font/google no RootLayout em vez de @import no globals.css", () => {
    const layoutContent = readFileSync(resolve(process.cwd(), "src/app/layout.tsx"), "utf8");
    const cssContent = readFileSync(resolve(process.cwd(), "src/app/globals.css"), "utf8");

    expect(layoutContent).toContain('from "next/font/google"');
    expect(layoutContent).toContain("Manrope(");
    expect(cssContent).not.toContain('@import "@fontsource-variable/manrope";');
  });
});
