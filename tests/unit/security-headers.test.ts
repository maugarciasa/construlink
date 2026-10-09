import { describe, expect, it } from "vitest";
import nextConfig from "../../next.config";

describe("next.config headers", () => {
  it("provides required security headers for all routes", async () => {
    expect(nextConfig.headers).toBeDefined();
    const configHeaders = await nextConfig.headers!();
    expect(configHeaders).toHaveLength(1);
    expect(configHeaders[0].source).toBe("/:path*");

    const headerMap = Object.fromEntries(
      configHeaders[0].headers.map((h) => [h.key.toLowerCase(), h.value]),
    );

    expect(headerMap["x-content-type-options"]).toBe("nosniff");
    expect(headerMap["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    expect(headerMap["x-frame-options"]).toBe("DENY");
    expect(headerMap["permissions-policy"]).toBe("camera=(self), microphone=(self), geolocation=()");
    expect(headerMap["content-security-policy-report-only"]).toBeDefined();
    expect(headerMap["content-security-policy-report-only"]).toContain("default-src 'self'");
    expect(headerMap["content-security-policy-report-only"]).toContain("frame-ancestors 'none'");
    expect(headerMap["content-security-policy-report-only"]).toContain("form-action 'self'");
    expect(headerMap["content-security-policy-report-only"]).toContain("connect-src 'self'");
    expect(headerMap["content-security-policy-report-only"]).toContain("img-src 'self' data: blob:");
  });

  it("adds Strict-Transport-Security in production and omits it otherwise", async () => {
    const originalEnv = process.env.NODE_ENV;
    try {
      (process.env as Record<string, string | undefined>)["NODE_ENV"] = "production";
      const prodHeaders = await nextConfig.headers!();
      const prodMap = Object.fromEntries(
        prodHeaders[0].headers.map((h) => [h.key.toLowerCase(), h.value]),
      );
      expect(prodMap["strict-transport-security"]).toBe("max-age=31536000; includeSubDomains");

      (process.env as Record<string, string | undefined>)["NODE_ENV"] = "development";
      const devHeaders = await nextConfig.headers!();
      const devMap = Object.fromEntries(
        devHeaders[0].headers.map((h) => [h.key.toLowerCase(), h.value]),
      );
      expect(devMap["strict-transport-security"]).toBeUndefined();
    } finally {
      (process.env as Record<string, string | undefined>)["NODE_ENV"] = originalEnv;
    }
  });

  it("enforces Content-Security-Policy in production and uses Report-Only in development", async () => {
    const originalEnv = process.env.NODE_ENV;
    try {
      (process.env as Record<string, string | undefined>)["NODE_ENV"] = "production";
      const prodHeaders = await nextConfig.headers!();
      const prodMap = Object.fromEntries(
        prodHeaders[0].headers.map((h) => [h.key.toLowerCase(), h.value]),
      );
      expect(prodMap["content-security-policy"]).toBeDefined();
      expect(prodMap["content-security-policy"]).toContain("default-src 'self'");
      expect(prodMap["content-security-policy"]).toContain("frame-ancestors 'none'");
      expect(prodMap["content-security-policy"]).toContain("form-action 'self'");
      expect(prodMap["content-security-policy-report-only"]).toBeUndefined();

      (process.env as Record<string, string | undefined>)["NODE_ENV"] = "development";
      const devHeaders = await nextConfig.headers!();
      const devMap = Object.fromEntries(
        devHeaders[0].headers.map((h) => [h.key.toLowerCase(), h.value]),
      );
      expect(devMap["content-security-policy-report-only"]).toBeDefined();
      expect(devMap["content-security-policy"]).toBeUndefined();
    } finally {
      (process.env as Record<string, string | undefined>)["NODE_ENV"] = originalEnv;
    }
  });
});
