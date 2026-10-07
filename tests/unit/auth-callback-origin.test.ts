import { NextRequest } from "next/server";
import { afterEach, expect, it, vi } from "vitest";
import { GET } from "../../src/app/auth/callback/route";

afterEach(() => vi.unstubAllEnvs());

it("redirects to the public application origin, not the container host", async () => {
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://construlink.example");

  const response = await GET(new NextRequest("http://0.0.0.0:3000/auth/callback?next=/obras/nova"));

  expect(response.headers.get("location")).toBe("https://construlink.example/obras/nova");
});

it("falls back to the request origin when no public URL is configured", async () => {
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "");

  const response = await GET(new NextRequest("http://localhost:3000/auth/callback?next=/obras/nova"));

  expect(response.headers.get("location")).toBe("http://localhost:3000/obras/nova");
});
