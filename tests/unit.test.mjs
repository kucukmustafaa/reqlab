import test from 'node:test';
import assert from 'node:assert/strict';
import {
  interpolate,
  mergeVariables,
  runScript,
  prepareRequestPayload,
  diffCollectionSnapshots,
  bumpSemver,
} from '../shared/engine.mjs';
import {
  parseCurl,
  importPostmanV21,
  exportPostmanV21,
  importOpenApi,
  exportOpenApi,
  parseDataFile,
} from '../shared/importers.mjs';
import {
  generateCodeSnippet,
  generatePipelineConfig,
  generateMarkdownDocs,
} from '../shared/codegen.mjs';

test('Unit: variable interpolation & dynamic Postman tokens', () => {
  const vars = mergeVariables({
    globals: [{ key: 'host', value: 'global.dev', enabled: true }],
    collection: [{ key: 'host', value: 'col.dev', enabled: true }, { key: 'ver', value: 'v2', enabled: true }],
    environment: [{ key: 'host', value: 'prod.dev', enabled: true }],
    iteration: { userId: '42' },
  });

  assert.equal(vars.host, 'prod.dev');
  assert.equal(vars.ver, 'v2');
  assert.equal(vars.userId, '42');

  const resolved = interpolate('https://{{host}}/{{ver}}/users/{{userId}}?id={{$guid}}&ts={{$timestamp}}', vars);
  assert.match(resolved, /^https:\/\/prod\.dev\/v2\/users\/42\?id=[0-9a-f-]{36}&ts=\d+$/);
});

test('Unit: pm.* test sandbox assertions & environment mutations', () => {
  const script = `
    pm.test("Status is 200", () => {
      pm.response.to.have.status(200);
      pm.response.to.have.header("content-type", "application/json");
      pm.response.to.have.jsonBody("user.role", "admin");
    });
    pm.test("Expect chain assertions", () => {
      const body = pm.response.json();
      pm.expect(body.items).to.be.an("array").and.have.lengthOf(2);
      pm.expect(body.user.name).to.include("Ada");
      pm.expect(pm.response.responseTime).to.be.below(200);
      pm.expect(body.user.role).to.not.equal("guest");
    });
    pm.environment.set("extractedRole", pm.response.json().user.role);
    console.log("Executed assertions successfully");
  `;

  const result = runScript(script, {
    response: {
      status: 200,
      statusText: 'OK',
      durationMs: 48,
      sizeBytes: 120,
      headers: { 'content-type': 'application/json; charset=utf-8' },
      body: JSON.stringify({ user: { name: 'Ada Lovelace', role: 'admin' }, items: [1, 2] }),
    },
    vars: {},
  });

  assert.equal(result.error, null);
  assert.equal(result.testResults.length, 2);
  assert.equal(result.testResults.every((t) => t.passed), true);
  assert.equal(result.envMutations.extractedRole, 'admin');
  assert.equal(result.consoleLogs.length, 1);
});

test('Unit: prepareRequestPayload handles Bearer, Basic, API Key, Path & Query params', () => {
  const req = {
    method: 'POST',
    url: '{{baseUrl}}/users/:id',
    pathParams: [{ key: 'id', value: '99', enabled: true }],
    params: [{ key: 'expand', value: 'roles', enabled: true }],
    headers: [{ key: 'X-Custom', value: '{{tag}}', enabled: true }],
    auth: { type: 'bearer', bearerToken: '{{token}}' },
    bodyMode: 'raw',
    bodyRawLang: 'json',
    bodyRaw: '{"active":true}',
  };

  const payload = prepareRequestPayload(req, { baseUrl: 'https://api.veridian.dev', tag: 'v1', token: 'secret123' });
  assert.equal(payload.method, 'POST');
  assert.equal(payload.url, 'https://api.veridian.dev/users/99?expand=roles');
  assert.equal(payload.headers.Authorization, 'Bearer secret123');
  assert.equal(payload.headers['X-Custom'], 'v1');
  assert.equal(payload.headers['Content-Type'], 'application/json');
  assert.equal(payload.body, '{"active":true}');
});

test('Unit: cURL importer parses headers, auth, JSON body, and query params', () => {
  const parsed = parseCurl(
    `curl -X POST 'https://api.example.com/v1/orders?dryRun=true' \\
      -H 'Authorization: Bearer tok_abc' \\
      -H 'Content-Type: application/json' \\
      -d '{"item":"keyboard","qty":2}'`
  );
  assert.equal(parsed.method, 'POST');
  assert.equal(parsed.url, 'https://api.example.com/v1/orders');
  assert.equal(parsed.params[0].key, 'dryRun');
  assert.equal(parsed.auth.type, 'bearer');
  assert.equal(parsed.auth.bearerToken, 'tok_abc');
  assert.equal(parsed.bodyMode, 'raw');
  assert.equal(JSON.parse(parsed.bodyRaw).qty, 2);
});

test('Unit: Postman v2.1 & OpenAPI 3.0 YAML/JSON import/export round-trip', () => {
  const openApiYaml = `
openapi: 3.0.3
info:
  title: Billing API
  version: 2.1.0
servers:
  - url: https://billing.veridian.dev
paths:
  /invoices/{id}:
    get:
      tags: [Invoices]
      summary: Get Invoice
      parameters:
        - name: expand
          in: query
          required: true
          example: line_items
`;
  const col = importOpenApi(openApiYaml);
  assert.equal(col.name, 'Billing API');
  assert.equal(col.version, '2.1.0');
  assert.equal(col.items[0].kind, 'folder');
  assert.equal(col.items[0].name, 'Invoices');

  const pmJson = exportPostmanV21(col);
  assert.equal(pmJson.info.name, 'Billing API');
  const reimported = importPostmanV21(pmJson);
  assert.equal(reimported.items[0].items[0].name, 'Get Invoice');

  const oasOut = exportOpenApi(reimported);
  assert.equal(oasOut.openapi, '3.0.3');
  assert.ok(oasOut.paths['/invoices/{id}']?.get);
});

test('Unit: CSV & JSON data file parser', () => {
  const csvRows = parseDataFile('user,role\nada,admin\nlinus,maintainer');
  assert.equal(csvRows.length, 2);
  assert.equal(csvRows[0].user, 'ada');
  assert.equal(csvRows[1].role, 'maintainer');

  const jsonRows = parseDataFile('[{"env":"dev"},{"env":"prod"}]');
  assert.equal(jsonRows.length, 2);
  assert.equal(jsonRows[1].env, 'prod');
});

test('Unit: Semantic version bump & collection snapshot diffing', () => {
  assert.equal(bumpSemver('1.2.3', 'patch'), '1.2.4');
  assert.equal(bumpSemver('1.2.3', 'minor'), '1.3.0');
  assert.equal(bumpSemver('1.2.3', 'major'), '2.0.0');

  const v1 = [
    { id: 'r1', kind: 'request', name: 'Get Users', method: 'GET', url: '/users' },
    { id: 'r2', kind: 'request', name: 'Old Endpoint', method: 'DELETE', url: '/old' },
  ];
  const v2 = [
    { id: 'r1', kind: 'request', name: 'Get Users', method: 'GET', url: '/v2/users' },
    { id: 'r3', kind: 'request', name: 'Create User', method: 'POST', url: '/v2/users' },
  ];
  const diff = diffCollectionSnapshots(v1, v2);
  assert.equal(diff.summary.added, 1);
  assert.equal(diff.summary.removed, 1);
  assert.equal(diff.summary.modified, 1);
  assert.equal(diff.summary.unchanged, 0);
});

test('Unit: Multi-language codegen, CI pipeline generator & Markdown docs', () => {
  const req = {
    name: 'List Orders',
    method: 'GET',
    url: 'https://api.veridian.dev/orders',
    headers: [{ key: 'Accept', value: 'application/json', enabled: true }],
    params: [],
    auth: { type: 'bearer', bearerToken: 'tok_1' },
    bodyMode: 'none',
  };
  assert.match(generateCodeSnippet(req, 'curl'), /curl -X GET/);
  assert.match(generateCodeSnippet(req, 'python-requests'), /import requests/);
  assert.match(generateCodeSnippet(req, 'go-http'), /http\.NewRequest/);
  assert.match(generateCodeSnippet(req, 'rust-reqwest'), /reqwest::Client::new/);

  const ghYaml = generatePipelineConfig({ provider: 'github-actions' });
  assert.match(ghYaml, /npx veridian run/);
  assert.match(ghYaml, /junit-report\.xml/);

  const md = generateMarkdownDocs({ name: 'Orders API', version: '1.0.0', items: [req] });
  assert.match(md, /# Orders API/);
  assert.match(md, /List Orders/);
});
