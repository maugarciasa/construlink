import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readdirSync } from "node:fs";
import { NextRequest } from "next/server";

const getClaims = vi.fn(async () => ({ data: null }));
vi.mock("@supabase/ssr", () => ({ createServerClient: () => ({ auth: { getClaims } }) }));

import { proxy } from "@/proxy";

const request = (path: string) => new NextRequest(`http://localhost:3000${path}`);
const nonceOf = (csp: string | null) => csp?.match(/'nonce-([^']+)'/)?.[1];

describe("CSP com nonce no proxy", () => {
  beforeEach(() => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://x.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");
    getClaims.mockClear();
  });
  afterEach(() => vi.unstubAllEnvs());

  it("toda página recebe a CSP com um nonce novo, sem consultar a sessão fora das rotas de login e de obra", async () => {
    const first = (await proxy(request("/recuperar-senha"))).headers.get("content-security-policy");
    const second = (await proxy(request("/recuperar-senha"))).headers.get("content-security-policy");
    expect(nonceOf(first)).toBeTruthy();
    expect(nonceOf(second)).toBeTruthy();
    expect(nonceOf(first)).not.toBe(nonceOf(second));
    expect(getClaims).not.toHaveBeenCalled();
  });

  it("repassa a mesma CSP ao render, que tira dela o nonce dos scripts do Next", async () => {
    const response = await proxy(request("/obras"));
    const csp = response.headers.get("content-security-policy");
    const nonce = nonceOf(csp);
    expect(nonce).toBeTruthy();
    expect(response.headers.get("x-middleware-request-content-security-policy")).toBe(csp);
    expect(response.headers.get("x-middleware-request-x-nonce")).toBe(nonce);
    expect(getClaims).toHaveBeenCalledTimes(1);
  });

  it("toda rota da área privada lê a sessão, para gravar os cookies renovados", async () => {
    const folders = readdirSync("src/app/(private)", { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name);
    expect(folders).toContain("avisos");
    for (const folder of folders) {
      getClaims.mockClear();
      await proxy(request(`/${folder}`));
      expect(getClaims, folder).toHaveBeenCalledTimes(1);
    }
  });
});
