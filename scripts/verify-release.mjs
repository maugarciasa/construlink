import assert from "node:assert/strict";

const [address, expected] = process.argv.slice(2);
assert.ok(address && /^[a-f0-9]{40}$/i.test(expected ?? ""), "Usage: node scripts/verify-release.mjs <https-url> <full-release-sha>");
const base = new URL(address);
assert.equal(base.protocol, "https:", "Public release check requires HTTPS");
assert.ok(!base.username && !base.password, "Do not put credentials in the URL");
const get = (path) => fetch(new URL(path, base), { redirect: "manual", signal: AbortSignal.timeout(10000) });
for (const path of ["/api/health/live", "/api/health/ready", "/api/health/release"]) {
  const response = await get(path);
  assert.equal(response.status, 200, `${path} failed`);
  assert.ok(response.headers.get("cache-control")?.includes("no-store"), `${path} must not be cached`);
  if (path.endsWith("release")) assert.equal((await response.json()).release, expected, "Unexpected deployed SHA; do not declare deployment complete");
}
const login = await get("/entrar");
assert.equal(login.status, 200);
assert.ok(login.headers.get("content-security-policy")?.includes("default-src 'self'"), "Active CSP missing");
assert.equal(login.headers.get("x-frame-options"), "DENY");
const privatePage = await get("/obras");
assert.ok([303, 307, 308].includes(privatePage.status), "Private page did not redirect without cookies");
assert.equal(new URL(privatePage.headers.get("location"), base).pathname, "/entrar");
console.log(`Release verified: ${expected}; health, security headers and unauthenticated redirect passed.`);
