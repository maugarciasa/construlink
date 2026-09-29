/* Privacy boundary: only public shell assets are cached. Never cache navigations or private responses. */
const SHELL_CACHE = "construlink-shell-v1";
const SHELL_ASSETS = ["/offline.html", "/icons/icon.svg", "/icons/icon-180.png", "/icons/icon-192.png", "/icons/icon-512.png"];
const PRIVATE_PATH = /^\/(?:api(?:\/|$)|auth(?:\/|$)|rest(?:\/|$)|storage(?:\/|$)|functions(?:\/|$)|realtime(?:\/|$)|graphql(?:\/|$)|obras(?:\/|$)|configuracoes(?:\/|$))/i;
const SHELL_URL = new URL("/offline.html", self.location.origin).href;

function clearShellCache() {
  return caches.delete(SHELL_CACHE);
}

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(SHELL_CACHE).then((cache) => cache.addAll(SHELL_ASSETS)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names
      .filter((name) => name.startsWith("construlink-shell-") && name !== SHELL_CACHE)
      .map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "CLEAR_PWA_SHELL") {
    event.waitUntil((async () => {
      await clearShellCache();
      event.ports?.[0]?.postMessage({ type: "PWA_SHELL_CLEARED" });
    })());
  }
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;

  if (PRIVATE_PATH.test(url.pathname)) {
    if (request.mode !== "navigate") return;
    event.respondWith(fetch(request).catch(async () => {
      const shell = await caches.open(SHELL_CACHE);
      return (await shell.match(SHELL_URL)) ?? Response.error();
    }));
    return;
  }

  if (request.mode === "navigate") {
    // Network-only navigation. A failed request shows a generic offline message, never stale HTML.
    event.respondWith(fetch(request).catch(async () => {
      const shell = await caches.open(SHELL_CACHE);
      return (await shell.match(SHELL_URL)) ?? Response.error();
    }));
    return;
  }

  if (SHELL_ASSETS.includes(url.pathname)) {
    event.respondWith(fetch(request).then(async (response) => {
      if (response.ok && response.type === "basic") {
        const shell = await caches.open(SHELL_CACHE);
        await shell.put(request, response.clone());
      }
      return response;
    }).catch(async () => {
      const shell = await caches.open(SHELL_CACHE);
      return (await shell.match(request)) ?? Response.error();
    }));
  }
});
