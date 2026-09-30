import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

describe("Mobile Table & Card Responsive Styles", () => {
  it("includes mobile card layout rules for finance tables in finance.css", () => {
    const cssPath = resolve(process.cwd(), "src/modules/finance/finance.css");
    const content = readFileSync(cssPath, "utf-8");

    // Must eliminate min-width: 780px on mobile
    expect(content).toContain("@media (max-width: 48rem)");
    expect(content).toContain(".finance-table");
    expect(content).toContain("display: flex");
    expect(content).toContain("flex-direction: column");
  });

  it("includes smooth touch scrolling for mobile tabs", () => {
    const cssPath = resolve(process.cwd(), "src/modules/finance/finance.css");
    const content = readFileSync(cssPath, "utf-8");

    expect(content).toContain("overflow-x: auto");
    expect(content).toContain("flex-wrap: nowrap");
  });

  it("includes mobile bottom bar and safe area support in globals.css", () => {
    const cssPath = resolve(process.cwd(), "src/app/globals.css");
    const content = readFileSync(cssPath, "utf-8");

    expect(content).toContain(".mobile-bottom-bar");
    expect(content).toContain("--sab");
    expect(content).toContain("font-size: 16px !important");
  });
});
