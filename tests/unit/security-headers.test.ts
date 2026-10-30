import { describe, expect, it } from "vitest";
import nextConfig from "../../next.config";

describe("next.config headers", () => {
  it("provides required security headers for all routes", async () => {
    expect(nextConfig.headers).toBeDefined();
    const configHeaders = await nextConfig.headers!();
    const globalRule = configHeaders.find((r) => r.source === "/:path*");
    expect(globalRule).toBeDefined();

    const headerMap = Object.fromEntries(
      globalRule!.headers.map((h) => [h.key.toLowerCase(), h.value]),
    );

    expect(headerMap["x-content-type-options"]).toBe("nosniff");
    expect(headerMap["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    expect(headerMap["x-frame-options"]).toBe("DENY");
    expect(headerMap["permissions-policy"]).toBe("camera=(self), microphone=(self), geolocation=()");
  });

  it("adds Strict-Transport-Security in production and omits it otherwise", async () => {
    const originalEnv = process.env.NODE_ENV;
    try {
      (process.env as Record<string, string | undefined>)["NODE_ENV"] = "production";
      const prodHeaders = await nextConfig.headers!();
      const prodGlobalRule = prodHeaders.find((r) => r.source === "/:path*");
      expect(prodGlobalRule).toBeDefined();
      const prodMap = Object.fromEntries(
        prodGlobalRule!.headers.map((h) => [h.key.toLowerCase(), h.value]),
      );
      expect(prodMap["strict-transport-security"]).toBe("max-age=31536000; includeSubDomains");

      (process.env as Record<string, string | undefined>)["NODE_ENV"] = "development";
      const devHeaders = await nextConfig.headers!();
      const devGlobalRule = devHeaders.find((r) => r.source === "/:path*");
      expect(devGlobalRule).toBeDefined();
      const devMap = Object.fromEntries(
        devGlobalRule!.headers.map((h) => [h.key.toLowerCase(), h.value]),
      );
      expect(devMap["strict-transport-security"]).toBeUndefined();
    } finally {
      (process.env as Record<string, string | undefined>)["NODE_ENV"] = originalEnv;
    }
  });

  it("leaves Content-Security-Policy to the proxy, which adds the per-request nonce", async () => {
    const originalEnv = process.env.NODE_ENV;
    try {
      for (const env of ["production", "development"]) {
        (process.env as Record<string, string | undefined>)["NODE_ENV"] = env;
        const configHeaders = await nextConfig.headers!();
        const globalRule = configHeaders.find((r) => r.source === "/:path*");
        expect(globalRule).toBeDefined();
        const keys = globalRule!.headers.map((h) => h.key.toLowerCase());
        expect(keys).not.toContain("content-security-policy");
        expect(keys).not.toContain("content-security-policy-report-only");
      }
    } finally {
      (process.env as Record<string, string | undefined>)["NODE_ENV"] = originalEnv;
    }
  });
});
