import { afterEach, expect, it, vi } from "vitest";
import { assertLocalE2EUrl, localE2ETarget } from "../../e2e/local-target";

afterEach(() => vi.unstubAllEnvs());

it("separates mobile and navigation stacks and rejects ambiguous selection", () => {
  vi.stubEnv("CONSTRULINK_E2E_MOBILE_ISOLATED", "1");
  vi.stubEnv("CONSTRULINK_E2E_NAVIGATION_ISOLATED", "0");
  expect(localE2ETarget()).toMatchObject({ projectId: "construlink-mobile-gate", port: "58521", mailPort: "58524" });
  expect(() => assertLocalE2EUrl("http://127.0.0.1:57421")).toThrow();
  expect(() => assertLocalE2EUrl("http://127.0.0.1:58521")).not.toThrow();
  vi.stubEnv("CONSTRULINK_E2E_NAVIGATION_ISOLATED", "1");
  expect(() => localE2ETarget()).toThrow(/one isolated/);
});

it("refuses remote, non-http and incorrect-port targets", () => {
  vi.stubEnv("CONSTRULINK_E2E_MOBILE_ISOLATED", "1");
  vi.stubEnv("CONSTRULINK_E2E_NAVIGATION_ISOLATED", "0");
  for (const url of ["https://127.0.0.1:58521", "http://example.com:58521", "http://127.0.0.1:56321", "http://127.0.0.1:58521@evil.test"]) {
    expect(() => assertLocalE2EUrl(url)).toThrow();
  }
});

it("preserves the existing navigation and default targets", () => {
  vi.stubEnv("CONSTRULINK_E2E_MOBILE_ISOLATED", "0");
  vi.stubEnv("CONSTRULINK_E2E_NAVIGATION_ISOLATED", "1");
  expect(localE2ETarget()).toMatchObject({ projectId: "construlink-navigation-gate", port: "57421" });
  vi.stubEnv("CONSTRULINK_E2E_NAVIGATION_ISOLATED", "0");
  expect(localE2ETarget()).toMatchObject({ projectId: "construlink-local-20260928-a83d", port: "56321" });
});
