import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

describe("PWA Shell Assets", () => {
  it("inclui o logo principal /icons/logo-96.png nos SHELL_ASSETS do Service Worker", () => {
    const swContent = readFileSync(resolve(process.cwd(), "public/sw.js"), "utf8");
    expect(swContent).toContain("construlink-shell-v4");
    expect(swContent).toMatch(/SHELL_ASSETS\s*=\s*\[[^\]]*"\/icons\/logo-96\.png"[^\]]*\]/);
  });

  it("sincroniza a chave de cache v4 no runtime da aplicação", () => {
    const runtimeContent = readFileSync(resolve(process.cwd(), "src/modules/pwa/runtime.tsx"), "utf8");
    expect(runtimeContent).toContain("construlink-shell-v4");
    expect(runtimeContent).not.toContain("construlink-shell-v3");
  });

  it("atende SHELL_ASSETS via estratégia Stale-While-Revalidate com retorno imediato do cache", () => {
    const swContent = readFileSync(resolve(process.cwd(), "public/sw.js"), "utf8");
    expect(swContent).toMatch(/cached\s*\?\?\s*networkFetch/);
  });
});
