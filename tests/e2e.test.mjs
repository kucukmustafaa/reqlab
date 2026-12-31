import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createApp } from '../server.js';

const execFileAsync = promisify(execFile);

let server;
let baseUrl;

test.before(async () => {
  const app = createApp();
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

test.after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('E2E: Health endpoint returns live metadata', async () => {
  const res = await fetch(`${baseUrl}/api/health`);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.status, 'ok');
  assert.equal(data.name, 'Veridian');
  assert.ok(data.version);
});

test('E2E: Server HTTP proxy executes REST, Bearer Auth, and GraphQL flows end-to-end', async () => {
  // 1. GET via proxy
  const listRes = await fetch(`${baseUrl}/api/proxy`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ method: 'GET', url: `${baseUrl}/api/demo/items` }),
  });
  assert.equal(listRes.status, 200);
  const listPayload = await listRes.json();
  assert.equal(listPayload.status, 200);
  assert.ok(listPayload.durationMs >= 0);
  assert.ok(listPayload.timing && typeof listPayload.timing.ttfbMs === 'number');
  const parsedItems = JSON.parse(listPayload.body);
  assert.ok(Array.isArray(parsedItems.items) && parsedItems.items.length > 0);

  // 2. Auth-check without Bearer -> 401; with Bearer -> 200
  const unauthRes = await fetch(`${baseUrl}/api/proxy`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ method: 'GET', url: `${baseUrl}/api/demo/auth-check` }),
  });
  assert.equal((await unauthRes.json()).status, 401);

  const authRes = await fetch(`${baseUrl}/api/proxy`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      method: 'GET',
      url: `${baseUrl}/api/demo/auth-check`,
      headers: { Authorization: 'Bearer e2e_secret_token' },
    }),
  });
  const authData = await authRes.json();
  assert.equal(authData.status, 200);
  assert.equal(JSON.parse(authData.body).authenticated, true);

  // 3. GraphQL query via proxy
  const gqlRes = await fetch(`${baseUrl}/api/proxy`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      method: 'POST',
      url: `${baseUrl}/api/demo/graphql`,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: 'query { viewer { name plan } }', variables: { limit: 3 } }),
    }),
  });
  const gqlData = await gqlRes.json();
  assert.equal(gqlData.status, 200);
  const gqlBody = JSON.parse(gqlData.body);
  assert.equal(gqlBody.data.echoVariables.limit, 3);
});

test('E2E: SSE proxy streams real-time server-sent events', async () => {
  const controller = new AbortController();
  const res = await fetch(`${baseUrl}/api/sse-proxy?url=${encodeURIComponent(`${baseUrl}/api/demo/sse`)}`, {
    signal: controller.signal,
  });
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type') || '', /text\/event-stream/);

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let chunkText = '';
  const { value } = await reader.read();
  chunkText += decoder.decode(value || new Uint8Array());
  controller.abort();
  assert.match(chunkText, /event: metric/);
  assert.match(chunkText, /latencyMs/);
});

test('E2E: Protected monitor execution endpoint rejects unauthenticated callers', async () => {
  const res = await fetch(`${baseUrl}/api/monitors/run`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ monitorId: 'fake-monitor' }),
  });
  assert.ok([401, 503].includes(res.status), `Expected 401 or 503, got ${res.status}`);
});

test('E2E: Headless Veridian CLI runs sample collection and emits JUnit & JSON reports', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'veridian-e2e-'));
  const envFile = path.join(tmpDir, 'env.json');
  const junitFile = path.join(tmpDir, 'junit.xml');
  const jsonFile = path.join(tmpDir, 'report.json');

  fs.writeFileSync(
    envFile,
    JSON.stringify({
      name: 'E2E Test Env',
      values: [
        { key: 'baseUrl', value: baseUrl, enabled: true },
        { key: 'apiToken', value: 'e2e_cli_token', enabled: true },
      ],
    })
  );

  const { stdout } = await execFileAsync(
    process.execPath,
    [
      'bin/veridian.js',
      'run',
      'examples/sample-collection.json',
      '-e',
      envFile,
      '--reporters',
      'cli,junit,json',
      '--reporter-junit-export',
      junitFile,
      '--reporter-json-export',
      jsonFile,
    ],
    { cwd: process.cwd() }
  );

  assert.match(stdout, /Summary: 4 requests/);
  assert.match(stdout, /0 failed/);

  const junitXml = fs.readFileSync(junitFile, 'utf8');
  assert.match(junitXml, /<testsuites name="Veridian"/);
  assert.match(junitXml, /failures="0"/);

  const jsonReport = JSON.parse(fs.readFileSync(jsonFile, 'utf8'));
  assert.equal(jsonReport.failedTests, 0);
  assert.equal(jsonReport.totalErrors, 0);
  assert.equal(jsonReport.executions.length, 4);

  fs.rmSync(tmpDir, { recursive: true, force: true });
});
