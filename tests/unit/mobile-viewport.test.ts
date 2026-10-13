import { describe, expect, it } from "vitest";
import { viewport } from "@/app/layout";

describe("Mobile Viewport Configuration", () => {
  it("exports device-width, initialScale 1, and viewportFit cover", () => {
    expect(viewport).toBeDefined();
    expect(viewport.width).toBe("device-width");
    expect(viewport.initialScale).toBe(1);
    expect(viewport.maximumScale).toBe(5);
    expect(viewport.viewportFit).toBe("cover");
    expect(viewport.interactiveWidget).toBe("resizes-content");
  });
});
