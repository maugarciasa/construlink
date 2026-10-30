import { describe, expect, it } from "vitest";
import nextConfig from "../../next.config";

describe("next.config headers", () => {
  it("inclui regras de Cache-Control para assets estáticos da pasta public", async () => {
    if (!nextConfig.headers) throw new Error("headers() não definido");
    const headerRules = await nextConfig.headers();

    const publicAssetsRule = headerRules.find((rule) => rule.source === "/icons/:path*");
    expect(publicAssetsRule).toBeDefined();

    const cacheHeader = publicAssetsRule?.headers.find((h) => h.key.toLowerCase() === "cache-control");
    expect(cacheHeader?.value).toContain("public");
    expect(cacheHeader?.value).toContain("max-age=86400");
    expect(cacheHeader?.value).toContain("stale-while-revalidate=604800");

    const manifestRule = headerRules.find((rule) => rule.source === "/manifest.webmanifest");
    expect(manifestRule).toBeDefined();

    const offlineRule = headerRules.find((rule) => rule.source === "/offline.html");
    expect(offlineRule).toBeDefined();

    const robotsRule = headerRules.find((rule) => rule.source === "/robots.txt");
    expect(robotsRule).toBeDefined();

    const globalSecurityRule = headerRules.find((rule) => rule.source === "/:path*");
    expect(globalSecurityRule).toBeDefined();
    expect(globalSecurityRule?.headers.some((h) => h.key === "X-Frame-Options")).toBe(true);
  });
});
