/* Privacy boundary: only public shell assets are cached. Never cache navigations or private responses. */
const SHELL_CACHE = "construlink-shell-v4";
const SHELL_ASSETS = ["/offline.html", "/icons/logo-96.png", "/icons/icon-180.png", "/icons/icon-192.png", "/icons/icon-512.png"];
const PRIVATE_PATH = /^\/(?:api(?:\/|$)|auth(?:\/|$)|rest(?:\/|$)|storage(?:\/|$)|functions(?:\/|$)|realtime(?:\/|$)|graphql(?:\/|$)|obras(?:\/|$)|configuracoes(?:\/|$))/i;
const SHELL_URL = new URL("/offline.html", self.location.origin).href;
const FALLBACK_OFFLINE_HTML = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Sem conexão · Construlink</title><style>:root{color-scheme:light dark;font-family:system-ui,sans-serif;background:#f4f4f4;color:#333333}@media (prefers-color-scheme:dark){:root{background:#1b2631;color:#f4f4f4}}body{box-sizing:border-box;display:grid;min-height:100svh;margin:0;padding:1.5rem;place-items:center}main{max-width:30rem}h1{margin-bottom:.5rem;font-size:clamp(1.25rem,5vw,2rem)}p{line-height:1.6}.retry{display:inline-flex;align-items:center;min-height:2.75rem;box-sizing:border-box;margin-top:1rem;padding:.6rem 1rem;border-radius:.6rem;background:#0071e3;color:white;font:inherit;font-weight:700;text-decoration:none}:focus-visible{outline:3px solid #0071e3;outline-offset:3px}</style></head><body><main><h1>Sem conexão</h1><p>Conecte-se à internet para acessar sua obra. Por segurança, dados financeiros e documentos não ficam disponíveis offline.</p><a class="retry" href="">Tentar novamente</a></main></body></html>`;

function getOfflineFallbackResponse() {
  return new Response(FALLBACK_OFFLINE_HTML, {
    status: 200,
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
}

async function clearOldShellCaches() {
  const names = await caches.keys();
  return Promise.all(names
    .filter((name) => name.startsWith("construlink-shell-") && name !== SHELL_CACHE)
    .map((name) => caches.delete(name)));
}

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(SHELL_CACHE).then((cache) => cache.addAll(SHELL_ASSETS)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    await clearOldShellCaches();
    await self.clients.claim();
  })());
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") {
    self.skipWaiting();
    return;
  }
  if (event.data?.type === "CLEAR_PWA_SHELL") {
    event.waitUntil((async () => {
      await clearOldShellCaches();
      const shell = await caches.open(SHELL_CACHE);
      const offlineAsset = await shell.match(SHELL_URL);
      if (!offlineAsset) {
        try {
          await shell.addAll(SHELL_ASSETS);
        } catch {
          // Preserves embedded fallback if offline
        }
      }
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
      return (await shell.match(SHELL_URL)) ?? getOfflineFallbackResponse();
    }));
    return;
  }

  if (request.mode === "navigate") {
    // Network-only navigation. A failed request shows a generic offline message, never stale HTML.
    event.respondWith(fetch(request).catch(async () => {
      const shell = await caches.open(SHELL_CACHE);
      return (await shell.match(SHELL_URL)) ?? getOfflineFallbackResponse();
    }));
    return;
  }

  if (SHELL_ASSETS.includes(url.pathname)) {
    event.respondWith(caches.open(SHELL_CACHE).then(async (shell) => {
      const cached = await shell.match(request);
      const networkFetch = fetch(request).then((response) => {
        if (response.ok && response.type === "basic") {
          shell.put(request, response.clone());
        }
        return response;
      }).catch(() => cached ?? Response.error());
      if (cached) {
        event.waitUntil(networkFetch);
      }
      return cached ?? networkFetch;
    }));
  }
});

self.addEventListener("push", (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { /* payload inválido: mostra o aviso genérico */ }
  // só caminho relativo ao site ("/x", nunca "//host"): payload forjado não leva para fora
  const url = typeof data.url === "string" && /^\/(?![\/\\])/.test(data.url) ? data.url : "/obras";
  event.waitUntil(self.registration.showNotification(data.title || "Construlink", {
    body: data.body || "Você tem contas a pagar.",
    icon: "/icons/icon-192.png",
    badge: "/icons/icon-192.png",
    tag: data.tag || "vencimento",
    data: { url },
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const raw = event.notification.data?.url;
  const safe = typeof raw === "string" && /^\/(?![\/\\])/.test(raw) ? raw : "/obras";
  const target = new URL(safe, self.location.origin).href;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of windows) {
      if ("focus" in client) {
        await client.focus();
        if (client.url !== target && "navigate" in client) {
          try { await client.navigate(target); } catch { await self.clients.openWindow(target); }
        }
        return;
      }
    }
    await self.clients.openWindow(target);
  })());
});