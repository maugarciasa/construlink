import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import manifest from "../../src/app/manifest";

const workerSource = readFileSync(new URL("../../public/sw.js", import.meta.url), "utf8");
const offlineHtml = readFileSync(new URL("../../public/offline.html", import.meta.url), "utf8");

function createWorker() {
  const listeners = new Map<string, (event: Record<string, unknown>) => void>();
  const stores = new Map<string, Map<string, unknown>>();
  const deletions: string[] = [];
  let offline = false;
  const keyOf = (key: unknown) => typeof key === "string" ? key : (key as { url: string }).url;
  const caches = {
    async open(name: string) {
      if (!stores.has(name)) stores.set(name, new Map());
      const entries = stores.get(name)!;
      return {
        async addAll(paths: string[]) {
          for (const path of paths) entries.set(`https://app.test${path}`, new Response(path === "/offline.html" ? offlineHtml : `shell:${path}`));
        },
        async match(key: unknown) { return entries.get(keyOf(key)); },
        async put(key: unknown, response: unknown) { entries.set(keyOf(key), response); },
      };
    },
    async keys() { return [...stores.keys()]; },
    async delete(name: string) {
      deletions.push(name);
      return stores.delete(name);
    },
  };
  const self = {
    location: { origin: "https://app.test" },
    clients: { claim: async () => undefined },
    skipWaiting: async () => undefined,
    addEventListener(type: string, listener: (event: Record<string, unknown>) => void) { listeners.set(type, listener); },
  };
  runInNewContext(workerSource, {
    self,
    caches,
    URL,
    Response,
    fetch: async (request: { url: string }) => {
      if (offline) throw new TypeError("offline");
      return new Response(`network:${new URL(request.url).pathname}`);
    },
  });

  async function dispatch(type: string, details: Record<string, unknown> = {}) {
    const pending: Promise<unknown>[] = [];
    let response: Promise<unknown> | undefined;
    const event = {
      ...details,
      waitUntil(value: Promise<unknown>) { pending.push(value); },
      respondWith(value: Promise<unknown>) { response = Promise.resolve(value); },
    };
    listeners.get(type)?.(event);
    await Promise.all(pending);
    return { response: response ? await response : undefined, intercepted: response !== undefined };
  }

  return {
    caches,
    deletions,
    stores,
    dispatch,
    setOffline(value: boolean) { offline = value; },
  };
}

describe("PWA privacy boundary", () => {
  it("publishes standalone install metadata with original light and dark-compatible branding", () => {
    const value = manifest();
    expect(value).toMatchObject({
      name: "Construlink",
      start_url: "/",
      scope: "/",
      display: "standalone",
      theme_color: "#0071e3",
      background_color: "#f4f4f4",
    });
    expect(value.shortcuts).toBeDefined();
    expect(value.shortcuts?.map((shortcut) => shortcut.url)).toEqual(["/obras", "/nova-despesa"]);
    expect(value.icons?.map((icon) => icon.src)).toEqual([
      "/icons/icon-180.png", "/icons/icon-192.png", "/icons/icon-512.png",
    ]);
  });

  it("includes valid-size private-brand PNG icons generated without image dependencies", () => {
    for (const size of [180, 192, 512]) {
      const bytes = readFileSync(join(process.cwd(), "public", "icons", `icon-${size}.png`));
      expect(bytes.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
      expect(bytes.readUInt32BE(16)).toBe(size);
      expect(bytes.readUInt32BE(20)).toBe(size);
    }
  });

  it("precaches only the public offline shell assets", async () => {
    const worker = createWorker();
    await worker.dispatch("install");
    expect(await worker.caches.keys()).toEqual(["construlink-shell-v4"]);
    expect([...worker.stores.get("construlink-shell-v4")!.keys()]).toEqual([
      "https://app.test/offline.html",
      "https://app.test/icons/logo-96.png",
      "https://app.test/icons/icon-180.png",
      "https://app.test/icons/icon-192.png",
      "https://app.test/icons/icon-512.png",
    ]);
    expect(offlineHtml).toContain("dados financeiros e documentos não ficam disponíveis offline");
  });

  it("never caches a private navigation and shows generic offline content when network fails", async () => {
    const worker = createWorker();
    await worker.dispatch("install");
    const before = [...worker.stores.get("construlink-shell-v4")!.keys()];
    const online = await worker.dispatch("fetch", {
      request: { url: "https://app.test/obras/work-id/financeiro", method: "GET", mode: "navigate" },
    });
    expect(await (online.response as Response).text()).toContain("/obras/work-id/financeiro");
    expect([...worker.stores.get("construlink-shell-v4")!.keys()]).toEqual(before);

    worker.setOffline(true);
    const offline = await worker.dispatch("fetch", {
      request: { url: "https://app.test/obras/work-id/financeiro", method: "GET", mode: "navigate" },
    });
    const body = await (offline.response as Response).text();
    expect(body).toContain("Sem conexão");
    expect(body).not.toContain("/obras/work-id/financeiro");
    expect([...worker.stores.get("construlink-shell-v4")!.keys()]).toEqual(before);
  });

  it("lets API and document fetches pass through without reading or writing CacheStorage", async () => {
    const worker = createWorker();
    await worker.dispatch("install");
    const before = [...worker.stores.get("construlink-shell-v4")!.keys()];
    for (const url of ["https://app.test/api/finance", "https://app.test/obras/work-id/documentos/file-id"]) {
      const result = await worker.dispatch("fetch", {
        request: { url, method: "GET", mode: "cors" },
      });
      expect(result.intercepted).toBe(false);
    }
    expect([...worker.stores.get("construlink-shell-v4")!.keys()]).toEqual(before);
  });

  it("clears only older shell caches at the logout navigation and preserves offline fallback", async () => {
    const worker = createWorker();
    await worker.dispatch("install");
    worker.stores.set("construlink-shell-v1", new Map());
    worker.stores.set("unrelated-cache", new Map());
    await worker.dispatch("fetch", {
      request: { url: "https://app.test/entrar", method: "GET", mode: "navigate" },
    });
    expect(worker.deletions).toEqual([]);
    const acknowledgements: unknown[] = [];
    await worker.dispatch("message", {
      data: { type: "CLEAR_PWA_SHELL" },
      ports: [{ postMessage: (message: unknown) => acknowledgements.push(message) }],
    });
    expect(worker.deletions).toEqual(["construlink-shell-v1"]);
    expect(await worker.caches.keys()).toEqual(["construlink-shell-v4", "unrelated-cache"]);
    expect(acknowledgements).toEqual([{ type: "PWA_SHELL_CLEARED" }]);

    // Navigating offline after logout must still render offline fallback with status 200
    worker.setOffline(true);
    const result = await worker.dispatch("fetch", {
      request: { url: "https://app.test/obras/example", method: "GET", mode: "navigate" },
    });
    expect((result.response as Response).status).toBe(200);
    const body = await (result.response as Response).text();
    expect(body).toContain("Sem conexão");
  });

  it("returns embedded fallback html when offline even if cache storage is empty", async () => {
    const worker = createWorker();
    worker.stores.clear();
    worker.setOffline(true);
    const result = await worker.dispatch("fetch", {
      request: { url: "https://app.test/obras/example", method: "GET", mode: "navigate" },
    });
    expect(result.intercepted).toBe(true);
    expect((result.response as Response).status).toBe(200);
    const body = await (result.response as Response).text();
    expect(body).toContain("Sem conexão");
  });

  it("offline.html e o fallback do SW não usam handlers inline (a CSP os bloqueia)", () => {
    expect(offlineHtml).not.toMatch(/\son\w+\s*=/i);
    expect(workerSource).not.toMatch(/\son(click|load|error)\s*=/i);
    expect(offlineHtml).toContain('<a class="retry" href="">Tentar novamente</a>');
    expect(workerSource).toContain('<a class="retry" href="">Tentar novamente</a>');
  });
});
