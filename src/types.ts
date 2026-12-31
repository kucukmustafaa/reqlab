export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'HEAD' | 'OPTIONS';
export type RequestProtocol = 'http' | 'graphql' | 'ws' | 'sse';

export interface KeyValueItem {
  id: string;
  key: string;
  value: string;
  enabled: boolean;
  secret?: boolean;
  type?: 'text' | 'file';
  description?: string;
}

export interface RequestAuth {
  type: 'inherit' | 'none' | 'bearer' | 'basic' | 'apikey' | 'oauth2';
  bearerToken?: string;
  basicUsername?: string;
  basicPassword?: string;
  apiKeyName?: string;
  apiKeyValue?: string;
  apiKeyIn?: 'header' | 'query';
  oauth2Token?: string;
  oauth2HeaderPrefix?: string;
}

export interface ApiRequestItem {
  id: string;
  kind: 'request';
  protocol: RequestProtocol;
  name: string;
  method: HttpMethod | string;
  url: string;
  params: KeyValueItem[];
  pathParams?: KeyValueItem[];
  headers: KeyValueItem[];
  auth: RequestAuth;
  bodyMode: 'none' | 'raw' | 'urlencoded' | 'form-data' | 'graphql';
  bodyRaw: string;
  bodyRawLang: 'json' | 'xml' | 'html' | 'text' | 'javascript';
  bodyUrlEncoded: KeyValueItem[];
  bodyFormData: KeyValueItem[];
  graphqlQuery: string;
  graphqlVariables: string;
  preRequestScript: string;
  testScript: string;
  description?: string;
}

export interface FolderItem {
  id: string;
  kind: 'folder';
  name: string;
  description?: string;
  items: CollectionNode[];
}

export type CollectionNode = ApiRequestItem | FolderItem;

export interface WorkspaceDoc {
  id: string;
  ownerId: string;
  name: string;
  description: string;
  type: 'personal' | 'team' | 'public';
  isPublic: boolean;
  memberEmails: string[];
  createdAt: number;
  updatedAt: number;
}

export interface ApiCollectionDoc {
  id: string;
  ownerId: string;
  workspaceId: string;
  name: string;
  description: string;
  version: string;
  isPublic: boolean;
  items: CollectionNode[];
  variables: KeyValueItem[];
  auth: RequestAuth;
  scripts: { preRequestScript: string; testScript: string };
  createdAt: number;
  updatedAt: number;
}

export interface CollectionVersionDoc {
  id: string;
  ownerId: string;
  collectionId: string;
  versionTag: string;
  branch: string;
  changelog: string;
  snapshot: CollectionNode[];
  itemCount: number;
  createdAt: number;
}

export interface EnvironmentDoc {
  id: string;
  ownerId: string;
  workspaceId: string;
  name: string;
  scope: 'environment' | 'global';
  variables: KeyValueItem[];
  createdAt: number;
  updatedAt: number;
}

export interface MockRoute {
  id: string;
  method: string;
  path: string;
  status: number;
  delayMs: number;
  headers: KeyValueItem[];
  body: string;
  enabled: boolean;
}

export interface MockServerDoc {
  id: string;
  ownerId: string;
  workspaceId: string;
  name: string;
  slug: string;
  description: string;
  isActive: boolean;
  isPublic: boolean;
  routes: MockRoute[];
  hitCount: number;
  createdAt: number;
  updatedAt: number;
}

export interface MonitorDoc {
  id: string;
  ownerId: string;
  workspaceId: string;
  collectionId: string;
  environmentId: string;
  name: string;
  cronExpression: string;
  enabled: boolean;
  lastStatus: 'healthy' | 'degraded' | 'failing' | 'pending';
  lastLatencyMs: number;
  lastPassRate: number;
  lastRunAt: number;
  createdAt: number;
  updatedAt: number;
}

export interface MonitorRunDoc {
  id: string;
  ownerId: string;
  monitorId: string;
  status: 'passed' | 'failed';
  totalRequests: number;
  passedTests: number;
  failedTests: number;
  avgLatencyMs: number;
  results: Array<{
    name: string;
    method: string;
    url: string;
    status: number;
    durationMs: number;
    error: string | null;
    tests: TestResultItem[];
  }>;
  executedAt: number;
}

export interface HistoryEntryDoc {
  id: string;
  ownerId: string;
  method: string;
  url: string;
  status: number;
  durationMs: number;
  sizeBytes: number;
  request: ApiRequestItem;
  createdAt: number;
}

export interface TestResultItem {
  name: string;
  passed: boolean;
  error: string | null;
  durationMs: number;
}

export interface ConsoleLogItem {
  level: 'log' | 'info' | 'warn' | 'error';
  message: string;
}

export interface ProxyResponse {
  status: number;
  statusText: string;
  headers: Record<string, string>;
  cookies: string[];
  body: string;
  isBinary?: boolean;
  contentType?: string;
  sizeBytes: number;
  durationMs: number;
  timing?: {
    ttfbMs: number;
    downloadMs: number;
    totalMs: number;
  };
  finalUrl?: string;
  error?: string;
  testResults?: TestResultItem[];
  consoleLogs?: ConsoleLogItem[];
  scriptError?: string | null;
}

export interface OpenTab {
  tabId: string;
  collectionId: string | null;
  request: ApiRequestItem;
  response: ProxyResponse | null;
  isDirty: boolean;
  isSending: boolean;
}

export type ActiveSection =
  | 'collections'
  | 'environments'
  | 'runner'
  | 'mocks'
  | 'monitors'
  | 'versions'
  | 'pipelines'
  | 'docs'
  | 'history';
