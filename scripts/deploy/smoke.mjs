// Roda dentro do container: `docker exec -i construlink-app node --input-type=module < smoke.mjs`.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const base = 'http://127.0.0.1:3000';
const statuses = {};
for (const path of ['/api/health/live', '/api/health/ready', '/api/health/release', '/entrar', '/']) {
  const response = await fetch(base + path, {redirect: 'manual', signal: AbortSignal.timeout(10000)});
  assert.equal(response.status, 200, path);
  statuses[path] = response.status;
  if (path === '/api/health/release') {
    const data = await response.json();
    assert.equal(data.release, process.env.APP_RELEASE_SHA);
    statuses.release = data.release;
  }
  if (path === '/entrar') {
    assert.ok(response.headers.get('content-security-policy')?.includes("default-src 'self'"));
    assert.equal(response.headers.get('x-frame-options'), 'DENY');
    assert.ok(response.headers.get('permissions-policy')?.includes('camera=(self)'));
    assert.ok((await response.text()).includes('Entrar'));
  }
}
const privatePage = await fetch(base + '/obras', {redirect: 'manual', signal: AbortSignal.timeout(10000)});
assert.ok([303, 307, 308].includes(privatePage.status));
assert.ok(new URL(privatePage.headers.get('location'), base).pathname === '/entrar');
statuses.privateRedirect = privatePage.status;
statuses.next = JSON.parse(readFileSync('/app/node_modules/next/package.json', 'utf8')).version;
console.log(JSON.stringify(statuses));
