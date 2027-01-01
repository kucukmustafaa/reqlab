/**
 * Veridian Chaos & Resilience Test Suite
 * Fault-injection tests verifying:
 *  1. SSRF / cloud metadata / forbidden protocol blocking
 *  2. Upstream hung sockets (timeout enforcement) and abrupt TCP connection resets
 *  3. High-concurrency chaotic burst traffic (mixed 2xx, 5xx, timeouts, malformed requests)
 *  4. Fuzzing & hostile script / parser inputs (prototype pollution, throwing pm.* scripts, corrupt specs)
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../server.js';
import { runScript } from '../shared/engine.mjs';
import { parseCurl, importOpenApi, importPostmanV21 } from '../shared/importers.mjs';

let appServer;
let appBaseUrl;
let chaosOriginServer;
let chaosBaseUrl;

test.before(async () => {
  // Start Veridian server
  const app = createApp();
  await new Promise((resolve) => {
    appServer = app.listen(0, '127.0.0.1', () => {
      appBaseUrl = `http://127.0.0.1:${appServer.address().port}`;
      resolve();
    });
  });

  // Start fault-injecting chaos upstream origin
  chaosOriginServer = http.createServer((req, res) => {
    if (req.url === '/hang') {
      // Never respond -> forces proxy timeout abort
      return;
    }
    if (req.url === '/drop') {
      // Abruptly destroy TCP socket mid-response
      req.socket.destroy();
      return;
    }
    if (req.url === '/flaky-503') {
      res.writeHead(503, { 'Content-Type': 'application/json', 'Retry-After': '1' });
      res.end(JSON.stringify({ error: 'Injected chaos 503 outage' }));
      return;
    }
    if (req.url === '/slow-ok') {
      setTimeout(() => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, delayed: true }));
      }, 80);
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('ok');
  });

  await new Promise((resolve) => {
    chaosOriginServer.listen(0, '127.0.0.1', () => {
      chaosBaseUrl = `http://127.0.0.1:${chaosOriginServer.address().port}`;
      resolve();
    });
  });
});

test.after(async () => {
  if (appServer) await new Promise((resolve) => appServer.close(resolve));
  if (chaosOriginServer) await new Promise((resolve) => chaosOriginServer.close(resolve));
});

test('Chaos: SSRF, cloud metadata, and non-HTTP protocol attacks are blocked', async () => {
  const hostileUrls = [
    'http://169.254.169.254/latest/meta-data/',
    'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token',
    'http://169.254.170.2/v2/credentials',
    'http://0.0.0.0:8080/api/health',
    'file:///etc/passwd',
    'ftp://malicious.invalid/secret',
    'javascript:alert(1)',
    'not a valid url :::://',
  ];

  for (const url of hostileUrls) {
    const res = await fetch(`${appBaseUrl}/api/proxy`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ method: 'GET', url }),
    });
    assert.equal(res.status, 400, `Expected HTTP 400 block for hostile URL: ${url}, got ${res.status}`);
  }

  // Also verify SSE proxy blocks metadata SSRF
  const sseRes = await fetch(
    `${appBaseUrl}/api/sse-proxy?url=${encodeURIComponent('http://169.254.169.254/latest/meta-data/')}`
  );
  assert.equal(sseRes.status, 400);
});

test('Chaos: Upstream hung socket triggers clean timeout abort without hanging server', async () => {
  const started = Date.now();
  const res = await fetch(`${appBaseUrl}/api/proxy`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      method: 'GET',
      url: `${chaosBaseUrl}/hang`,
      timeoutMs: 500,
    }),
  });
  const elapsed = Date.now() - started;
  assert.equal(res.status, 502);
  const data = await res.json();
  assert.match(data.error, /timed out/i);
  assert.ok(elapsed < 2500, `Expected timely abort (<2500ms), took ${elapsed}ms`);
});

test('Chaos: Abrupt TCP socket reset & 503 outage are handled gracefully', async () => {
  const dropRes = await fetch(`${appBaseUrl}/api/proxy`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ method: 'GET', url: `${chaosBaseUrl}/drop` }),
  });
  assert.equal(dropRes.status, 502);
  const dropBody = await dropRes.json();
  assert.ok(dropBody.error);

  const errRes = await fetch(`${appBaseUrl}/api/proxy`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ method: 'GET', url: `${chaosBaseUrl}/flaky-503` }),
  });
  assert.equal(errRes.status, 200);
  const errBody = await errRes.json();
  assert.equal(errBody.status, 503);
});

test('Chaos: High-concurrency mixed burst (40 simultaneous requests) preserves availability', async () => {
  const urls = [
    `${chaosBaseUrl}/slow-ok`,
    `${chaosBaseUrl}/flaky-503`,
    `${chaosBaseUrl}/drop`,
    `${appBaseUrl}/api/demo/items`,
    'http://169.254.169.254/latest/meta-data/',
  ];

  const requests = Array.from({ length: 40 }, (_, i) =>
    fetch(`${appBaseUrl}/api/proxy`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ method: 'GET', url: urls[i % urls.length], timeoutMs: 1500 }),
    })
  );

  const responses = await Promise.all(requests);
  assert.equal(responses.length, 40);

  // Every response must be a structured HTTP response (200, 400, or 502), never 500
  for (const r of responses) {
    assert.ok([200, 400, 502].includes(r.status), `Unexpected 5xx crash status: ${r.status}`);
  }

  // Server health must remain fast immediately after chaos burst
  const healthStart = Date.now();
  const health = await fetch(`${appBaseUrl}/api/health`);
  assert.equal(health.status, 200);
  assert.ok(Date.now() - healthStart < 500, 'Health check degraded after chaos burst');
});

test('Chaos: Hostile / malformed scripts & fuzz parser inputs never crash process', () => {
  // Throwing & syntax-broken user scripts are isolated cleanly
  const syntaxBroken = runScript('const x = {{{;', { response: { status: 200, body: '{}' } });
  assert.ok(syntaxBroken.error);

  const throwingTest = runScript(
    `pm.test("Should catch throw", () => { throw new Error("Injected runtime boom"); });
     pm.test("Still runs next test", () => { pm.expect(1 + 1).to.equal(2); });`,
    { response: { status: 200, body: '{}' } }
  );
  assert.equal(throwingTest.error, null);
  assert.equal(throwingTest.testResults.length, 2);
  assert.equal(throwingTest.testResults[0].passed, false);
  assert.equal(throwingTest.testResults[1].passed, true);

  // Fuzzing importers with corrupt payloads throws controlled errors instead of crashing
  assert.throws(() => parseCurl(''));
  assert.throws(() => parseCurl('curl --header "only-flag"'));
  assert.throws(() => importPostmanV21('{"broken": true}'));
  assert.throws(() => importOpenApi('not: valid: openapi: ['));

  // Prototype pollution attempt in JSON body does not pollute Object.prototype
  const protoAttempt = JSON.parse('{"__proto__":{"polluted":true}}');
  runScript('pm.expect(pm.response.json()).to.be.an("object");', {
    response: { status: 200, body: JSON.stringify(protoAttempt) },
  });
  assert.equal(({}).polluted, undefined);
});

test('Chaos: Hosted zero-egress demo mode blocks all external proxy & SSE targets (403) while keeping /api/demo open', async () => {
  const prev = process.env.DEMO_PROXY_SELF_ONLY;
  process.env.DEMO_PROXY_SELF_ONLY = 'true';
  try {
    // External third-party target on /api/proxy -> 403 DEMO_DIRECT_ONLY (zero server egress)
    const extRes = await fetch(`${appBaseUrl}/api/proxy`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer fake_user_token' },
      body: JSON.stringify({ method: 'GET', url: 'https://example.com' }),
    });
    assert.equal(extRes.status, 403);
    const extData = await extRes.json();
    assert.equal(extData.code, 'DEMO_DIRECT_ONLY');

    // External SSE target -> 403 blocked
    const sseExtRes = await fetch(
      `${appBaseUrl}/api/sse-proxy?url=${encodeURIComponent('https://example.com/events')}`
    );
    assert.equal(sseExtRes.status, 403);

    // Self-hosted /api/demo/items stays accessible for instant visitor exploration
    const demoRes = await fetch(`${appBaseUrl}/api/proxy`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ method: 'GET', url: `${appBaseUrl}/api/demo/items` }),
    });
    assert.equal(demoRes.status, 200);
  } finally {
    if (prev === undefined) delete process.env.DEMO_PROXY_SELF_ONLY;
    else process.env.DEMO_PROXY_SELF_ONLY = prev;
  }
});

test('Chaos: Global HTTP security headers are enforced and X-Powered-By is stripped', async () => {
  const res = await fetch(`${appBaseUrl}/api/health`);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('x-powered-by'), null);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('x-frame-options'), 'DENY');
  assert.equal(res.headers.get('referrer-policy'), 'no-referrer');
});
