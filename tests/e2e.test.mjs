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
  assert.equal(data.name, 'ReqLab');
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

  // 4. Relative path, localhost dual-stack, and bare host:port (no http://) on ephemeral port
  const port = new URL(baseUrl).port;
  for (const urlVariant of [
    '/api/demo/items',
    `http://localhost:${port}/api/demo/items`,
    `localhost:${port}/api/demo/items`,
  ]) {
    const r = await fetch(`${baseUrl}/api/proxy`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ method: 'GET', url: urlVariant }),
    });
    assert.equal(r.status, 200, `Expected 200 for ${urlVariant}`);
    const body = await r.json();
    assert.equal(body.status, 200, `Expected upstream 200 for ${urlVariant}`);
  }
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

test('E2E: Local-first state persists mocks & monitors, serves sandboxed /mock/:slug/*, and runs contract monitors', async () => {
  const statePayload = {
    version: 1,
    workspaces: [{ id: 'ws-e2e', ownerId: 'local', name: 'E2E Local', description: '', type: 'personal', isPublic: false, memberEmails: [], createdAt: 1, updatedAt: 1 }],
    collections: [
      {
        id: 'col-e2e',
        ownerId: 'local',
        workspaceId: 'ws-e2e',
        name: 'E2E Health Collection',
        description: '',
        version: '1.0.0',
        isPublic: false,
        items: [
          {
            id: 'req-e2e-1',
            kind: 'request',
            name: 'Health Check',
            protocol: 'http',
            method: 'GET',
            url: `${baseUrl}/api/health`,
            headers: [],
            queryParams: [],
            pathParams: [],
            auth: { type: 'none' },
            bodyMode: 'none',
            bodyRaw: '',
            graphqlQuery: '',
            graphqlVariables: '{}',
            formData: [],
            urlEncoded: [],
            preRequestScript: '',
            testScript: '',
          },
        ],
        variables: [],
        auth: { type: 'none' },
        scripts: { preRequestScript: '', testScript: '' },
        createdAt: 1,
        updatedAt: 1,
      },
    ],
    collection_versions: [],
    environments: [],
    mock_servers: [
      {
        id: 'e2e-mock',
        ownerId: 'local',
        workspaceId: 'ws-e2e',
        name: 'E2E Mock',
        slug: 'e2e-mock',
        description: '',
        isActive: true,
        isPublic: true,
        hitCount: 0,
        routes: [
          {
            id: 'r1',
            method: 'GET',
            path: '/hello',
            status: 201,
            delayMs: 0,
            headers: [
              { key: 'X-Custom', value: 'ReqLab', enabled: true },
              { key: 'Set-Cookie', value: 'evil=1', enabled: true },
            ],
            body: JSON.stringify({ ok: true, source: 'local-mock' }),
            enabled: true,
          },
        ],
        createdAt: 1,
        updatedAt: 1,
      },
    ],
    monitors: [
      {
        id: 'mon-e2e',
        ownerId: 'local',
        workspaceId: 'ws-e2e',
        collectionId: 'col-e2e',
        environmentId: '',
        name: 'Local Health Monitor',
        cronExpression: '*/15 * * * *',
        enabled: true,
        lastStatus: 'pending',
        lastLatencyMs: 0,
        lastPassRate: 100,
        lastRunAt: 0,
        createdAt: 1,
        updatedAt: 1,
      },
    ],
    monitor_runs: [],
    request_history: [],
  };

  const putRes = await fetch(`${baseUrl}/api/state`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(statePayload),
  });
  assert.equal(putRes.status, 200);

  const getRes = await fetch(`${baseUrl}/api/state`);
  assert.equal(getRes.status, 200);
  const loaded = await getRes.json();
  assert.equal(loaded.persisted, true);
  assert.equal(loaded.state.mock_servers[0].slug, 'e2e-mock');

  // Hit live persisted mock route and verify sandboxed CSP + stripped Set-Cookie
  const mockRes = await fetch(`${baseUrl}/mock/e2e-mock/hello`);
  assert.equal(mockRes.status, 201);
  assert.equal(mockRes.headers.get('x-custom'), 'ReqLab');
  assert.equal(mockRes.headers.get('set-cookie'), null);
  assert.match(mockRes.headers.get('content-security-policy') || '', /sandbox/);
  assert.deepEqual(await mockRes.json(), { ok: true, source: 'local-mock' });

  // Run persisted contract monitor
  const monRes = await fetch(`${baseUrl}/api/monitors/run`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ monitorId: 'mon-e2e' }),
  });
  assert.equal(monRes.status, 200);
  const monRun = await monRes.json();
  assert.equal(monRun.status, 'passed');
  assert.ok(monRun.passedTests >= 2);
  assert.equal(monRun.failedTests, 0);
});

test('E2E: Headless ReqLab CLI runs sample collection and emits JUnit & JSON reports', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'reqlab-e2e-'));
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
      'bin/reqlab.js',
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
  assert.match(junitXml, /<testsuites name="ReqLab"/);
  assert.match(junitXml, /failures="0"/);

  const jsonReport = JSON.parse(fs.readFileSync(jsonFile, 'utf8'));
  assert.equal(jsonReport.failedTests, 0);
  assert.equal(jsonReport.totalErrors, 0);
  assert.equal(jsonReport.executions.length, 4);

  fs.rmSync(tmpDir, { recursive: true, force: true });
});
