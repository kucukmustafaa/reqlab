import type {
  ApiCollectionDoc,
  ApiRequestItem,
  CollectionVersionDoc,
  EnvironmentDoc,
  MockServerDoc,
  MonitorDoc,
  WorkspaceDoc,
} from './types';

export function createBlankRequest(protocol: 'http' | 'graphql' | 'ws' | 'sse' = 'http'): ApiRequestItem {
  const id = `req_${Math.random().toString(36).slice(2, 10)}`;
  if (protocol === 'graphql') {
    return {
      id,
      kind: 'request',
      protocol: 'graphql',
      name: 'New GraphQL Query',
      method: 'POST',
      url: '{{baseUrl}}/api/demo/graphql',
      params: [],
      headers: [{ id: 'h1', key: 'Content-Type', value: 'application/json', enabled: true }],
      auth: { type: 'inherit' },
      bodyMode: 'graphql',
      bodyRaw: '',
      bodyRawLang: 'json',
      bodyUrlEncoded: [],
      bodyFormData: [],
      graphqlQuery: `query GetEndpoints($limit: Int) {\n  viewer { name plan version }\n  endpoints(limit: $limit) { id title status latencyMs }\n}`,
      graphqlVariables: `{\n  "limit": 5\n}`,
      preRequestScript: '',
      testScript: `pm.test("GraphQL status 200", () => {\n  pm.response.to.have.status(200);\n});\npm.test("Returns viewer & endpoints", () => {\n  const json = pm.response.json();\n  pm.expect(json.data).to.have.property("endpoints");\n});`,
    };
  }
  if (protocol === 'ws') {
    return {
      id,
      kind: 'request',
      protocol: 'ws',
      name: 'New WebSocket Stream',
      method: 'GET',
      url: 'wss://echo.websocket.events',
      params: [],
      headers: [],
      auth: { type: 'none' },
      bodyMode: 'none',
      bodyRaw: '{"event":"ping","ts":"{{$isoTimestamp}}"}',
      bodyRawLang: 'json',
      bodyUrlEncoded: [],
      bodyFormData: [],
      graphqlQuery: '',
      graphqlVariables: '{}',
      preRequestScript: '',
      testScript: '',
    };
  }
  if (protocol === 'sse') {
    return {
      id,
      kind: 'request',
      protocol: 'sse',
      name: 'New SSE Event Stream',
      method: 'GET',
      url: '{{baseUrl}}/api/demo/sse',
      params: [],
      headers: [{ id: 'h1', key: 'Accept', value: 'text/event-stream', enabled: true }],
      auth: { type: 'none' },
      bodyMode: 'none',
      bodyRaw: '',
      bodyRawLang: 'json',
      bodyUrlEncoded: [],
      bodyFormData: [],
      graphqlQuery: '',
      graphqlVariables: '{}',
      preRequestScript: '',
      testScript: '',
    };
  }

  return {
    id,
    kind: 'request',
    protocol: 'http',
    name: 'Untitled Request',
    method: 'GET',
    url: '{{baseUrl}}/api/demo/echo',
    params: [],
    headers: [{ id: 'h1', key: 'Accept', value: 'application/json', enabled: true }],
    auth: { type: 'inherit' },
    bodyMode: 'none',
    bodyRaw: '{\n  "hello": "world"\n}',
    bodyRawLang: 'json',
    bodyUrlEncoded: [],
    bodyFormData: [],
    graphqlQuery: '',
    graphqlVariables: '{}',
    preRequestScript: '',
    testScript: `pm.test("Status code is 200", () => {\n  pm.response.to.have.status(200);\n});`,
  };
}

export function getStarterWorkspaces(): WorkspaceDoc[] {
  const now = Date.now();
  return [
    {
      id: 'starter-ws',
      ownerId: '',
      name: 'Veridian Core Workspace',
      description: 'Open-source API workspace with REST, GraphQL, WebSocket, SSE, Mocks, Monitors & CI Pipelines',
      type: 'personal',
      isPublic: false,
      memberEmails: [],
      createdAt: now,
      updatedAt: now,
    },
  ];
}

export function getStarterEnvironments(origin: string): EnvironmentDoc[] {
  const now = Date.now();
  return [
    {
      id: 'starter-env-demo',
      ownerId: '',
      workspaceId: 'starter-ws',
      name: 'Production / Demo',
      scope: 'environment',
      variables: [
        { id: 'v1', key: 'baseUrl', value: origin, enabled: true, secret: false },
        { id: 'v2', key: 'apiToken', value: 'vrd_live_demo_9f8a7b6c5d4e', enabled: true, secret: true },
        { id: 'v3', key: 'envName', value: 'production', enabled: true, secret: false },
      ],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'starter-env-globals',
      ownerId: '',
      workspaceId: 'starter-ws',
      name: 'Globals',
      scope: 'global',
      variables: [
        { id: 'g1', key: 'clientName', value: 'Veridian-OpenSource', enabled: true, secret: false },
        { id: 'g2', key: 'apiVersion', value: 'v1', enabled: true, secret: false },
      ],
      createdAt: now,
      updatedAt: now,
    },
  ];
}

export function getStarterCollections(): ApiCollectionDoc[] {
  const now = Date.now();
  const reqList: ApiRequestItem = {
    id: 'starter-req-list',
    kind: 'request',
    protocol: 'http',
    name: 'List API Endpoints',
    method: 'GET',
    url: '{{baseUrl}}/api/demo/items',
    params: [{ id: 'p1', key: 'env', value: '{{envName}}', enabled: true }],
    headers: [
      { id: 'h1', key: 'Accept', value: 'application/json', enabled: true },
      { id: 'h2', key: 'X-Client', value: '{{clientName}}', enabled: true },
    ],
    auth: { type: 'none' },
    bodyMode: 'none',
    bodyRaw: '',
    bodyRawLang: 'json',
    bodyUrlEncoded: [],
    bodyFormData: [],
    graphqlQuery: '',
    graphqlVariables: '{}',
    preRequestScript: `console.log("Preparing GET items for env:", pm.variables.get("envName"));`,
    testScript: `pm.test("Status code is 200", () => {\n  pm.response.to.have.status(200);\n});\n\npm.test("Response contains items array", () => {\n  const body = pm.response.json();\n  pm.expect(body.items).to.be.an("array");\n  pm.expect(body.count).to.be.above(0);\n  pm.environment.set("lastItemId", body.items[0].id);\n});\n\npm.test("Response time < 1000ms", () => {\n  pm.expect(pm.response.responseTime).to.be.below(1000);\n});`,
    description: 'Fetches sample endpoints and validates response contract + latency assertions.',
  };

  const reqCreate: ApiRequestItem = {
    id: 'starter-req-create',
    kind: 'request',
    protocol: 'http',
    name: 'Create Endpoint Resource',
    method: 'POST',
    url: '{{baseUrl}}/api/demo/items',
    params: [],
    headers: [{ id: 'h1', key: 'Content-Type', value: 'application/json', enabled: true }],
    auth: { type: 'bearer', bearerToken: '{{apiToken}}' },
    bodyMode: 'raw',
    bodyRaw: JSON.stringify(
      {
        title: 'Webhook Event Processor',
        status: 'active',
        requestId: '{{$guid}}',
        createdAt: '{{$isoTimestamp}}',
      },
      null,
      2
    ),
    bodyRawLang: 'json',
    bodyUrlEncoded: [],
    bodyFormData: [],
    graphqlQuery: '',
    graphqlVariables: '{}',
    preRequestScript: `pm.environment.set("lastPayloadTime", new Date().toISOString());`,
    testScript: `pm.test("Resource created (201)", () => {\n  pm.response.to.have.status(201);\n});\n\npm.test("Returns created item with id", () => {\n  const data = pm.response.json();\n  pm.expect(data.created).to.be.true;\n  pm.expect(data.item).to.have.property("id");\n});`,
    description: 'Creates a new resource with dynamic {{$guid}} and {{$isoTimestamp}} interpolation.',
  };

  const reqAuth: ApiRequestItem = {
    id: 'starter-req-auth',
    kind: 'request',
    protocol: 'http',
    name: 'Verify Bearer Token',
    method: 'GET',
    url: '{{baseUrl}}/api/demo/auth-check',
    params: [],
    headers: [],
    auth: { type: 'bearer', bearerToken: '{{apiToken}}' },
    bodyMode: 'none',
    bodyRaw: '',
    bodyRawLang: 'json',
    bodyUrlEncoded: [],
    bodyFormData: [],
    graphqlQuery: '',
    graphqlVariables: '{}',
    preRequestScript: '',
    testScript: `pm.test("Bearer authentication accepted", () => {\n  pm.response.to.have.status(200);\n  const json = pm.response.json();\n  pm.expect(json.authenticated).to.be.true;\n  pm.expect(json.scheme).to.equal("Bearer");\n});`,
    description: 'Validates Bearer token injection from active environment secrets.',
  };

  const reqGql = createBlankRequest('graphql');
  reqGql.id = 'starter-req-gql';
  reqGql.name = 'GraphQL Viewer & Endpoints';
  reqGql.description = 'Executes a GraphQL query with typed variables against the demo GraphQL endpoint.';

  const reqSse = createBlankRequest('sse');
  reqSse.id = 'starter-req-sse';
  reqSse.name = 'Live Metrics SSE Stream';
  reqSse.description = 'Connects to a real-time Server-Sent Events stream and inspects incoming frames.';

  return [
    {
      id: 'starter-col',
      ownerId: '',
      workspaceId: 'starter-ws',
      name: 'Veridian Starter API',
      description: 'Ready-to-run starter collection showcasing REST, Bearer Auth, GraphQL, SSE, dynamic variables, and automated pm.test assertions.',
      version: '1.0.0',
      isPublic: true,
      items: [
        {
          id: 'starter-fld-rest',
          kind: 'folder',
          name: 'REST Endpoints',
          description: 'Core HTTP requests with scripts & contract assertions',
          items: [reqList, reqCreate, reqAuth],
        },
        {
          id: 'starter-fld-realtime',
          kind: 'folder',
          name: 'GraphQL & Real-Time',
          description: 'GraphQL queries and live streaming protocols',
          items: [reqGql, reqSse],
        },
      ],
      variables: [{ id: 'cv1', key: 'service', value: 'core-api', enabled: true, secret: false }],
      auth: { type: 'none' },
      scripts: { preRequestScript: '', testScript: '' },
      createdAt: now,
      updatedAt: now,
    },
  ];
}

export function getStarterVersions(starterCol: ApiCollectionDoc): CollectionVersionDoc[] {
  return [
    {
      id: 'starter-ver-100',
      ownerId: '',
      collectionId: starterCol.id,
      versionTag: 'v1.0.0',
      branch: 'main',
      changelog: 'Initial release with REST endpoints, GraphQL query, SSE stream, and test assertions.',
      snapshot: starterCol.items,
      itemCount: 5,
      createdAt: Date.now() - 3600_000,
    },
  ];
}

export function getStarterMockServers(): MockServerDoc[] {
  const now = Date.now();
  return [
    {
      id: 'starter-mock',
      ownerId: '',
      workspaceId: 'starter-ws',
      name: 'Demo Payments Mock',
      slug: 'demo-payments',
      description: 'Sign in and click Save Mock Server to publish live hosted /mock/<slug>/* endpoints.',
      isActive: true,
      isPublic: true,
      routes: [
        {
          id: 'mr1',
          method: 'GET',
          path: '/invoices',
          status: 200,
          delayMs: 120,
          headers: [{ id: 'mh1', key: 'X-Mock-Version', value: '1.0', enabled: true }],
          body: JSON.stringify({ invoices: [{ id: 'inv_101', amount: 4900, currency: 'USD', status: 'paid' }] }, null, 2),
          enabled: true,
        },
        {
          id: 'mr2',
          method: 'POST',
          path: '/invoices/:id/refund',
          status: 202,
          delayMs: 250,
          headers: [],
          body: JSON.stringify({ refunded: true, status: 'processing' }, null, 2),
          enabled: true,
        },
      ],
      hitCount: 0,
      createdAt: now,
      updatedAt: now,
    },
  ];
}

export function getStarterMonitors(): MonitorDoc[] {
  const now = Date.now();
  return [
    {
      id: 'starter-mon',
      ownerId: '',
      workspaceId: 'starter-ws',
      collectionId: 'starter-col',
      environmentId: 'starter-env-demo',
      name: 'Core API Contract Monitor',
      cronExpression: '*/15 * * * *',
      enabled: true,
      lastStatus: 'pending',
      lastLatencyMs: 0,
      lastPassRate: 100,
      lastRunAt: 0,
      createdAt: now,
      updatedAt: now,
    },
  ];
}
