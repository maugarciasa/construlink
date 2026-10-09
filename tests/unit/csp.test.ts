import { describe, expect, it } from "vitest";
import { contentSecurityPolicy } from "@/lib/csp";

const directive = (csp: string, name: string) => csp.split("; ").find((part) => part.startsWith(`${name} `));
const policy = (dev = false) => contentSecurityPolicy({ nonce: "abc123", supabaseUrl: "https://x.supabase.co/rest", dev });

describe("contentSecurityPolicy", () => {
  it("só roda script com o nonce da requisição, sem 'unsafe-inline'", () => {
    expect(directive(policy(), "script-src")).toBe("script-src 'self' 'nonce-abc123' 'strict-dynamic'");
  });

  it("mantém o service worker na própria origem, que o 'strict-dynamic' deixaria de aceitar", () => {
    expect(directive(policy(), "worker-src")).toBe("worker-src 'self'");
  });

  it("mantém as outras diretivas, com a origem do Supabase", () => {
    const csp = policy();
    for (const expected of [
      "default-src 'self'",
      "frame-ancestors 'none'",
      "connect-src 'self' https://x.supabase.co",
      "img-src 'self' data: blob: https://x.supabase.co",
      "style-src 'self' 'unsafe-inline'",
      "font-src 'self' data:",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ]) {
      expect(csp.split("; ")).toContain(expected);
    }
  });

  it("libera 'unsafe-eval' só em desenvolvimento", () => {
    expect(directive(policy(true), "script-src")).toContain("'unsafe-eval'");
    expect(directive(policy(), "script-src")).not.toContain("'unsafe-eval'");
  });
});
