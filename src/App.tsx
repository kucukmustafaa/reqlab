import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Upload,
  Download,
  Plus,
  CheckCircle2,
  AlertCircle,
  GitBranch,
  Briefcase,
  Palette,
  HardDrive,
} from 'lucide-react';
import type {
  ActiveSection,
  ApiCollectionDoc,
  ApiRequestItem,
  CollectionNode,
  CollectionVersionDoc,
  EnvironmentDoc,
  HistoryEntryDoc,
  MockServerDoc,
  MonitorDoc,
  MonitorRunDoc,
  OpenTab,
  RequestProtocol,
  WorkspaceDoc,
} from './types';
import {
  createBlankRequest,
  getStarterCollections,
  getStarterEnvironments,
  getStarterMockServers,
  getStarterMonitors,
  getStarterVersions,
  getStarterWorkspaces,
} from './defaultData';
import { Sidebar } from './components/Sidebar';
import { RequestBuilder } from './components/RequestBuilder';
import { ImportExportModal } from './components/ImportExportModal';
import {
  ApiDocsView,
  CollectionRunnerView,
  EnvironmentsView,
  MockServersView,
  MonitorsView,
  PipelinesView,
  VersioningView,
} from './components/ProModules';
import {
  bumpSemver,
  flattenCollectionItems,
  mergeVariables,
  prepareRequestPayload,
  runScript,
} from '../shared/engine.mjs';
import { exportPostmanV21 } from '../shared/importers.mjs';
import { executeViaProxyOrBrowser } from './lib/executeHttp';

const LOCAL_STORAGE_KEY = 'reqlab-workspace-state-v1';

interface PersistedStudioState {
  version: number;
  workspaces: WorkspaceDoc[];
  collections: ApiCollectionDoc[];
  collection_versions: CollectionVersionDoc[];
  environments: EnvironmentDoc[];
  mock_servers: MockServerDoc[];
  monitors: MonitorDoc[];
  monitor_runs: MonitorRunDoc[];
  request_history: HistoryEntryDoc[];
}

function makeId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

function replaceNodeInTree(nodes: CollectionNode[], target: ApiRequestItem): { nodes: CollectionNode[]; found: boolean } {
  let found = false;
  const next = nodes.map((n) => {
    if (n.kind === 'request' && n.id === target.id) {
      found = true;
      return target;
    }
    if (n.kind === 'folder') {
      const sub = replaceNodeInTree(n.items, target);
      if (sub.found) {
        found = true;
        return { ...n, items: sub.nodes };
      }
    }
    return n;
  });
  return { nodes: next, found };
}

function addRequestToFolder(nodes: CollectionNode[], folderId: string, req: ApiRequestItem): CollectionNode[] {
  return nodes.map((n) => {
    if (n.kind === 'folder' && n.id === folderId) {
      return { ...n, items: [...n.items, req] };
    }
    if (n.kind === 'folder') {
      return { ...n, items: addRequestToFolder(n.items, folderId, req) };
    }
    return n;
  });
}

function deleteNodeInTree(nodes: CollectionNode[], nodeId: string): CollectionNode[] {
  return nodes
    .filter((n) => n.id !== nodeId)
    .map((n) => (n.kind === 'folder' ? { ...n, items: deleteNodeInTree(n.items, nodeId) } : n));
}

function refreshLocalStarterEnvs(envs: EnvironmentDoc[], currentOrigin: string): EnvironmentDoc[] {
  return envs.map((env) => {
    if (env.id !== 'starter-env-demo') return env;
    return {
      ...env,
      variables: env.variables.map((v) => {
        if (v.key === 'baseUrl' && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(String(v.value || '').trim())) {
          return { ...v, value: currentOrigin };
        }
        return v;
      }),
    };
  });
}

function readBrowserState(): Partial<PersistedStudioState> | null {
  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as Partial<PersistedStudioState>;
  } catch {
    return null;
  }
}

export default function App() {
  const origin = typeof window !== 'undefined' ? window.location.origin : 'http://127.0.0.1:8080';
  const starterWorkspaces = useMemo(() => getStarterWorkspaces(), []);
  const starterEnvs = useMemo(() => getStarterEnvironments(origin), [origin]);
  const starterCols = useMemo(() => getStarterCollections(), []);
  const starterVersions = useMemo(() => getStarterVersions(starterCols[0]), [starterCols]);
  const starterMocks = useMemo(() => getStarterMockServers(), []);
  const starterMonitors = useMemo(() => getStarterMonitors(), []);

  const initialLocal = useMemo(() => readBrowserState(), []);

  const [workspaces, setWorkspaces] = useState<WorkspaceDoc[]>(
    initialLocal?.workspaces?.length ? initialLocal.workspaces : starterWorkspaces
  );
  const [collections, setCollections] = useState<ApiCollectionDoc[]>(
    initialLocal?.collections?.length ? initialLocal.collections : starterCols
  );
  const [versions, setVersions] = useState<CollectionVersionDoc[]>(
    initialLocal?.collection_versions?.length ? initialLocal.collection_versions : starterVersions
  );
  const [environments, setEnvironments] = useState<EnvironmentDoc[]>(
    initialLocal?.environments?.length ? refreshLocalStarterEnvs(initialLocal.environments, origin) : starterEnvs
  );
  const [mocks, setMocks] = useState<MockServerDoc[]>(
    initialLocal?.mock_servers?.length ? initialLocal.mock_servers : starterMocks
  );
  const [monitors, setMonitors] = useState<MonitorDoc[]>(
    initialLocal?.monitors?.length ? initialLocal.monitors : starterMonitors
  );
  const [monitorRuns, setMonitorRuns] = useState<MonitorRunDoc[]>(
    initialLocal?.monitor_runs || []
  );
  const [history, setHistory] = useState<HistoryEntryDoc[]>(
    initialLocal?.request_history || []
  );

  const [storageLabel, setStorageLabel] = useState<'disk' | 'browser'>('disk');
  const [storagePathHint, setStoragePathHint] = useState<string>('~/.reqlab');
  const hydratedRef = useRef(false);
  const readOnlyServerRef = useRef(false);

  const [activeSection, setActiveSection] = useState<ActiveSection>('collections');
  const [theme, setTheme] = useState<'emerald' | 'ember' | 'indigo' | 'daylight'>(() => {
    if (typeof window === 'undefined') return 'emerald';
    const saved = window.localStorage.getItem('reqlab-theme');
    return saved === 'ember' || saved === 'indigo' || saved === 'emerald' || saved === 'daylight' ? saved : 'emerald';
  });
  const [importOpen, setImportOpen] = useState(false);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      window.localStorage.setItem('reqlab-theme', theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string>(workspaces[0]?.id || 'starter-ws');
  const [activeEnvId, setActiveEnvId] = useState<string>(
    environments.find((e) => e.scope === 'environment')?.id || 'starter-env-demo'
  );
  const [runningMonitorId, setRunningMonitorId] = useState<string | null>(null);

  // Initial open tab from first collection
  const firstStarterReq: ApiRequestItem =
    (collections[0] ? (flattenCollectionItems(collections[0].items)[0] as ApiRequestItem | undefined) : undefined) ||
    createBlankRequest('http');

  const [tabs, setTabs] = useState<OpenTab[]>([
    {
      tabId: 'tab_initial',
      collectionId: collections[0]?.id || null,
      request: firstStarterReq,
      response: null,
      isDirty: false,
      isSending: false,
    },
  ]);
  const [activeTabId, setActiveTabId] = useState<string>('tab_initial');

  const notify = (text: string, type: 'ok' | 'err' = 'ok') => {
    setToast({ text, type });
    setTimeout(() => setToast((cur) => (cur?.text === text ? null : cur)), 3500);
  };

  // Hydrate persisted state from local disk server (/api/state) on mount
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/state');
        if (!res.ok) throw new Error('State API unavailable');
        const data = await res.json();
        if (cancelled) return;

        readOnlyServerRef.current = Boolean(data.readOnly);
        if (data.readOnly) {
          setStorageLabel('browser');
          setStoragePathHint('Browser localStorage (Hosted Demo)');
        } else {
          setStorageLabel('disk');
          setStoragePathHint(data.storagePath || '~/.reqlab');
        }

        if (data.persisted && data.state) {
          const s = data.state as Partial<PersistedStudioState>;
          if (s.workspaces?.length) setWorkspaces(s.workspaces);
          if (s.collections?.length) setCollections(s.collections);
          if (s.collection_versions?.length) setVersions(s.collection_versions);
          if (s.environments?.length) setEnvironments(refreshLocalStarterEnvs(s.environments, origin));
          if (s.mock_servers?.length) setMocks(s.mock_servers);
          if (s.monitors?.length) setMonitors(s.monitors);
          if (Array.isArray(s.monitor_runs)) setMonitorRuns(s.monitor_runs);
          if (Array.isArray(s.request_history)) setHistory(s.request_history);
        } else if (!data.readOnly) {
          // Seed disk store once with starter collections & mocks so /mock/:slug/* works immediately
          await fetch('/api/state', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              version: 1,
              workspaces,
              collections,
              collection_versions: versions,
              environments,
              mock_servers: mocks,
              monitors,
              monitor_runs: monitorRuns,
              request_history: history,
            }),
          }).catch(() => {});
        }
      } catch {
        if (!cancelled) {
          readOnlyServerRef.current = true;
          setStorageLabel('browser');
          setStoragePathHint('Browser localStorage');
        }
      } finally {
        if (!cancelled) hydratedRef.current = true;
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Persist every studio state change automatically to localStorage + local disk (/api/state)
  useEffect(() => {
    const snapshot: PersistedStudioState = {
      version: 1,
      workspaces,
      collections,
      collection_versions: versions,
      environments,
      mock_servers: mocks,
      monitors,
      monitor_runs: monitorRuns,
      request_history: history,
    };

    try {
      window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(snapshot));
    } catch {
      // ignore quota errors
    }

    if (!hydratedRef.current || readOnlyServerRef.current) return;

    const timer = window.setTimeout(() => {
      fetch('/api/state', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(snapshot),
      }).catch(() => {});
    }, 250);

    return () => window.clearTimeout(timer);
  }, [workspaces, collections, versions, environments, mocks, monitors, monitorRuns, history]);

  const effectiveWorkspaceId = workspaces.some((w) => w.id === activeWorkspaceId)
    ? activeWorkspaceId
    : workspaces[0]?.id || 'starter-ws';

  const sortedHistory = useMemo(
    () => [...history].sort((a, b) => b.createdAt - a.createdAt),
    [history]
  );

  const globalEnv = environments.find((e) => e.scope === 'global');
  const activeEnv =
    environments.find((e) => e.id === activeEnvId && e.scope === 'environment') ||
    environments.find((e) => e.scope === 'environment');

  const activeTab = tabs.find((t) => t.tabId === activeTabId) || tabs[0];
  const activeTabCollection = collections.find((c) => c.id === activeTab?.collectionId);

  const mergedVars = useMemo(
    () =>
      mergeVariables({
        globals: globalEnv?.variables || [],
        collection: activeTabCollection?.variables || [],
        environment: activeEnv?.variables || [],
      }) as Record<string, string>,
    [globalEnv, activeTabCollection, activeEnv]
  );

  // --- WORKSPACE ACTIONS ---
  const handleCreateWorkspace = async () => {
    const name = window.prompt('Workspace name (e.g. Payments Team API):');
    if (!name?.trim()) return;
    const now = Date.now();
    const ws: WorkspaceDoc = {
      id: makeId('ws'),
      ownerId: 'local',
      name: name.trim().slice(0, 100),
      description: 'Local API workspace',
      type: 'team',
      isPublic: false,
      memberEmails: [],
      createdAt: now,
      updatedAt: now,
    };
    setWorkspaces((prev) => [...prev, ws]);
    setActiveWorkspaceId(ws.id);
    notify(`Workspace "${ws.name}" created`);
  };

  // --- COLLECTION ACTIONS ---
  const upsertCollection = (col: ApiCollectionDoc, forceCreate = false): string => {
    const now = Date.now();
    if (forceCreate || !collections.some((c) => c.id === col.id)) {
      const id = col.id && !col.id.startsWith('starter-new') && !col.id.startsWith('starter-import') ? col.id : makeId('col');
      const created: ApiCollectionDoc = { ...col, id, ownerId: 'local', workspaceId: effectiveWorkspaceId, createdAt: now, updatedAt: now };
      setCollections((prev) => [...prev, created]);
      return id;
    }
    setCollections((prev) => prev.map((c) => (c.id === col.id ? { ...col, updatedAt: now } : c)));
    return col.id;
  };

  const handleCreateCollection = async () => {
    const name = window.prompt('New Collection name:', 'Payments API');
    if (!name?.trim()) return;
    const blankReq = createBlankRequest('http');
    const now = Date.now();
    const newId = upsertCollection(
      {
        id: makeId('col'),
        ownerId: 'local',
        workspaceId: effectiveWorkspaceId,
        name: name.trim(),
        description: '',
        version: '1.0.0',
        isPublic: false,
        items: [blankReq],
        variables: [{ id: 'v1', key: 'baseUrl', value: origin, enabled: true, secret: false }],
        auth: { type: 'none' },
        scripts: { preRequestScript: '', testScript: '' },
        createdAt: now,
        updatedAt: now,
      },
      true
    );
    openRequestInTab(newId, blankReq);
    notify(`Collection "${name.trim()}" saved`);
  };

  const handleAddRequest = async (colId: string, folderId?: string) => {
    const col = collections.find((c) => c.id === colId);
    if (!col) return;
    const req = createBlankRequest('http');
    const nextItems = folderId ? addRequestToFolder(col.items, folderId, req) : [...col.items, req];
    const savedId = upsertCollection({ ...col, items: nextItems });
    openRequestInTab(savedId, req);
    notify('Request added to collection');
  };

  const handleAddFolder = async (colId: string) => {
    const folderName = window.prompt('Folder name:', 'Authentication');
    if (!folderName?.trim()) return;
    const col = collections.find((c) => c.id === colId);
    if (!col) return;
    const nextItems: CollectionNode[] = [
      ...col.items,
      { id: makeId('fld'), kind: 'folder', name: folderName.trim(), items: [] },
    ];
    upsertCollection({ ...col, items: nextItems });
    notify(`Folder "${folderName.trim()}" added`);
  };

  const handleDeleteCollection = async (colId: string) => {
    setCollections((prev) => prev.filter((c) => c.id !== colId));
    notify('Collection deleted');
  };

  const handleDeleteNode = async (colId: string, nodeId: string) => {
    const col = collections.find((c) => c.id === colId);
    if (!col) return;
    upsertCollection({ ...col, items: deleteNodeInTree(col.items, nodeId) });
    notify('Item removed');
  };

  const handleImportCollection = async (
    parsed: Omit<ApiCollectionDoc, 'id' | 'ownerId' | 'workspaceId' | 'createdAt' | 'updatedAt' | 'isPublic'>
  ) => {
    const now = Date.now();
    upsertCollection(
      {
        ...parsed,
        id: makeId('col'),
        ownerId: 'local',
        workspaceId: effectiveWorkspaceId,
        isPublic: false,
        createdAt: now,
        updatedAt: now,
      },
      true
    );
    setActiveSection('collections');
    notify(`Imported collection "${parsed.name}"`);
  };

  // --- REQUEST TAB & EXECUTION ACTIONS ---
  const openRequestInTab = (collectionId: string | null, req: ApiRequestItem) => {
    setActiveSection('collections');
    const existing = tabs.find((t) => t.request.id === req.id);
    if (existing) {
      setActiveTabId(existing.tabId);
      return;
    }
    const tabId = makeId('tab');
    setTabs((prev) => [
      ...prev,
      { tabId, collectionId, request: structuredClone(req), response: null, isDirty: false, isSending: false },
    ]);
    setActiveTabId(tabId);
  };

  const handleNewTab = (protocol: RequestProtocol = 'http') => {
    const req = createBlankRequest(protocol);
    const tabId = makeId('tab');
    setTabs((prev) => [
      ...prev,
      { tabId, collectionId: collections[0]?.id || null, request: req, response: null, isDirty: true, isSending: false },
    ]);
    setActiveTabId(tabId);
    setActiveSection('collections');
  };

  const handleCloseTab = (tabId: string) => {
    setTabs((prev) => {
      const next = prev.filter((t) => t.tabId !== tabId);
      if (activeTabId === tabId) {
        setActiveTabId(next[next.length - 1]?.tabId || '');
      }
      return next;
    });
  };

  const handleUpdateRequest = (tabId: string, updater: (r: ApiRequestItem) => ApiRequestItem) => {
    setTabs((prev) => prev.map((t) => (t.tabId === tabId ? { ...t, request: updater(t.request), isDirty: true } : t)));
  };

  const handleSaveTab = async (tabId: string) => {
    const tab = tabs.find((t) => t.tabId === tabId);
    if (!tab) return;
    const targetCol = collections.find((c) => c.id === tab.collectionId) || collections[0];
    if (!targetCol) {
      notify('Create a collection first before saving a request.', 'err');
      return;
    }
    const replaced = replaceNodeInTree(targetCol.items, tab.request);
    const nextItems = replaced.found ? replaced.nodes : [...targetCol.items, tab.request];
    const savedColId = upsertCollection({ ...targetCol, items: nextItems });
    setTabs((prev) => prev.map((t) => (t.tabId === tabId ? { ...t, collectionId: savedColId, isDirty: false } : t)));
    notify(`Saved "${tab.request.name}"`);
  };

  const handleSendRequest = async (tabId: string) => {
    const tab = tabs.find((t) => t.tabId === tabId);
    if (!tab) return;

    setTabs((prev) => prev.map((t) => (t.tabId === tabId ? { ...t, isSending: true } : t)));

    try {
      const req = tab.request;
      const col = collections.find((c) => c.id === tab.collectionId);
      const workingVars = { ...mergedVars };

      // 1. Pre-request script execution
      const preResult = runScript(req.preRequestScript, { request: req, vars: workingVars });
      for (const [k, v] of Object.entries(preResult.envMutations)) {
        if (v === null) delete workingVars[k];
        else workingVars[k] = String(v);
      }

      const payload = prepareRequestPayload(req, workingVars, col?.auth);
      if (!payload.url || !payload.url.trim()) {
        throw new Error('Request URL is empty. Enter a URL (e.g. https://api.github.com/zen or /api/demo/items).');
      }

      const data = await executeViaProxyOrBrowser({
        method: payload.method,
        url: payload.url,
        headers: payload.headers,
        body: payload.body,
      });

      if (data.error) {
        setTabs((prev) =>
          prev.map((t) =>
            t.tabId === tabId
              ? { ...t, isSending: false, response: { ...data, consoleLogs: preResult.consoleLogs } }
              : t
          )
        );
        return;
      }

      // 2. Post-response test script execution
      const postResult = runScript(req.testScript, {
        request: payload,
        response: data,
        vars: workingVars,
      });

      const combinedLogs = [...preResult.consoleLogs, ...postResult.consoleLogs];

      setTabs((prev) =>
        prev.map((t) =>
          t.tabId === tabId
            ? {
                ...t,
                isSending: false,
                response: {
                  ...data,
                  testResults: postResult.testResults,
                  consoleLogs: combinedLogs,
                  scriptError: preResult.error || postResult.error,
                },
              }
            : t
        )
      );

      // 3. Persist execution history locally
      const entry: HistoryEntryDoc = {
        id: makeId('hist'),
        ownerId: 'local',
        method: payload.method,
        url: payload.url.slice(0, 2048),
        status: Number(data.status || 0),
        durationMs: Number(data.durationMs || 0),
        sizeBytes: Number(data.sizeBytes || 0),
        request: structuredClone(req),
        createdAt: Date.now(),
      };
      setHistory((prev) => [entry, ...prev].slice(0, 200));
    } catch (err) {
      setTabs((prev) =>
        prev.map((t) =>
          t.tabId === tabId
            ? {
                ...t,
                isSending: false,
                response: {
                  status: 0,
                  statusText: 'Network Error',
                  headers: {},
                  cookies: [],
                  body: '',
                  sizeBytes: 0,
                  durationMs: 0,
                  error: err instanceof Error ? err.message : String(err),
                },
              }
            : t
        )
      );
    }
  };

  // --- ENVIRONMENT ACTIONS ---
  const handleSaveEnvironment = async (env: EnvironmentDoc) => {
    const now = Date.now();
    if (!environments.some((e) => e.id === env.id)) {
      const created: EnvironmentDoc = {
        ...env,
        id: makeId('env'),
        ownerId: 'local',
        workspaceId: effectiveWorkspaceId,
        createdAt: now,
        updatedAt: now,
      };
      setEnvironments((prev) => [...prev, created]);
      if (created.scope === 'environment') setActiveEnvId(created.id);
    } else {
      setEnvironments((prev) => prev.map((e) => (e.id === env.id ? { ...env, updatedAt: now } : e)));
    }
    notify(`Saved environment "${env.name}"`);
  };

  const handleCreateEnvironment = async (name: string) => {
    const now = Date.now();
    const created: EnvironmentDoc = {
      id: makeId('env'),
      ownerId: 'local',
      workspaceId: effectiveWorkspaceId,
      name: name.slice(0, 100),
      scope: 'environment',
      variables: [{ id: 'v1', key: 'baseUrl', value: origin, enabled: true, secret: false }],
      createdAt: now,
      updatedAt: now,
    };
    setEnvironments((prev) => [...prev, created]);
    setActiveEnvId(created.id);
    notify(`Created environment "${name}"`);
  };

  const handleDeleteEnvironment = async (id: string) => {
    setEnvironments((prev) => prev.filter((e) => e.id !== id));
    notify('Environment deleted');
  };

  // --- MOCK SERVER ACTIONS ---
  const handleSaveMock = async (mock: MockServerDoc) => {
    const now = Date.now();
    const safeSlug = (mock.slug || 'mock-api')
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, '-')
      .replace(/^-+/, 'm-')
      .slice(0, 64);

    const updated: MockServerDoc = {
      ...mock,
      ownerId: 'local',
      workspaceId: effectiveWorkspaceId,
      slug: safeSlug,
      updatedAt: now,
    };

    setMocks((prev) =>
      prev.some((m) => m.id === mock.id)
        ? prev.map((m) => (m.id === mock.id ? updated : m))
        : [...prev, { ...updated, id: safeSlug, createdAt: now }]
    );
    notify(`Mock Server live at /mock/${safeSlug}`);
  };

  const handleCreateMock = async () => {
    const slug = `api-${Math.random().toString(36).slice(2, 8)}`;
    const now = Date.now();
    const created: MockServerDoc = {
      id: slug,
      ownerId: 'local',
      workspaceId: effectiveWorkspaceId,
      name: `Mock Server (${slug})`,
      slug,
      description: 'Local live mock server',
      isActive: true,
      isPublic: true,
      routes: [
        {
          id: 'r1',
          method: 'GET',
          path: '/hello',
          status: 200,
          delayMs: 50,
          headers: [],
          body: JSON.stringify({ message: 'Hello from ReqLab Live Mock Server!', slug }, null, 2),
          enabled: true,
        },
      ],
      hitCount: 0,
      createdAt: now,
      updatedAt: now,
    };
    setMocks((prev) => [...prev, created]);
    notify(`Created live mock server /mock/${slug}`);
  };

  const handleDeleteMock = async (id: string) => {
    setMocks((prev) => prev.filter((m) => m.id !== id));
    notify('Mock server deleted');
  };

  // --- MONITOR ACTIONS ---
  const handleCreateMonitor = async (
    mon: Omit<MonitorDoc, 'id' | 'ownerId' | 'workspaceId' | 'createdAt' | 'updatedAt'>
  ) => {
    const now = Date.now();
    const created: MonitorDoc = {
      ...mon,
      id: makeId('mon'),
      ownerId: 'local',
      workspaceId: effectiveWorkspaceId,
      createdAt: now,
      updatedAt: now,
    };
    setMonitors((prev) => [...prev, created]);
    notify(`Monitor "${mon.name}" created`);
  };

  const handleDeleteMonitor = async (id: string) => {
    setMonitors((prev) => prev.filter((m) => m.id !== id));
    notify('Monitor deleted');
  };

  const handleRunMonitorNow = async (monitorId: string) => {
    const monitor = monitors.find((m) => m.id === monitorId);
    if (!monitor) return;
    setRunningMonitorId(monitorId);
    try {
      const col = collections.find((c) => c.id === monitor.collectionId);
      const envDoc = environments.find((e) => e.id === monitor.environmentId);
      const res = await fetch('/api/monitors/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ monitorId, collection: col, environment: envDoc }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Monitor run failed');

      const newRun: MonitorRunDoc = {
        id: data.id,
        ownerId: 'local',
        monitorId,
        status: data.status,
        totalRequests: data.totalRequests,
        passedTests: data.passedTests,
        failedTests: data.failedTests,
        avgLatencyMs: data.avgLatencyMs,
        results: data.results || [],
        executedAt: data.executedAt,
      };
      setMonitorRuns((prev) => [newRun, ...prev].slice(0, 200));
      if (data.monitorPatch) {
        setMonitors((prev) => prev.map((m) => (m.id === monitorId ? { ...m, ...data.monitorPatch } : m)));
      }
      notify(`Monitor run ${String(data.status).toUpperCase()}: ${data.passedTests} passed, ${data.failedTests} failed (${data.avgLatencyMs}ms)`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Monitor run failed', 'err');
    } finally {
      setRunningMonitorId(null);
    }
  };

  // --- VERSIONING ACTIONS ---
  const handleCreateSnapshot = async (
    col: ApiCollectionDoc,
    releaseType: 'patch' | 'minor' | 'major',
    branch: string,
    changelog: string
  ) => {
    const nextVer = bumpSemver(col.version, releaseType);
    const savedColId = upsertCollection({ ...col, version: nextVer });
    const flatCount = flattenCollectionItems(col.items).length;
    const snap: CollectionVersionDoc = {
      id: makeId('ver'),
      ownerId: 'local',
      collectionId: savedColId,
      versionTag: `v${nextVer}`,
      branch: branch.slice(0, 64),
      changelog: changelog.slice(0, 2000),
      snapshot: structuredClone(col.items),
      itemCount: flatCount,
      createdAt: Date.now(),
    };
    setVersions((prev) => [snap, ...prev]);
    notify(`Published snapshot v${nextVer} on ${branch}`);
  };

  const handleRollbackVersion = async (col: ApiCollectionDoc, ver: CollectionVersionDoc) => {
    upsertCollection({ ...col, items: structuredClone(ver.snapshot), version: ver.versionTag.replace(/^v/, '') });
    notify(`Restored "${col.name}" to ${ver.versionTag}`);
  };

  const handleClearHistory = async () => {
    setHistory([]);
    notify('History cleared');
  };

  const handleToggleDocsPublic = async (col: ApiCollectionDoc) => {
    upsertCollection({ ...col, isPublic: !col.isPublic });
    notify(!col.isPublic ? 'Collection documentation marked Public' : 'Collection documentation set to Private');
  };

  const handleExportCollection = (col: ApiCollectionDoc) => {
    const json = JSON.stringify(exportPostmanV21(col), null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${col.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.postman_collection.json`;
    a.click();
    notify(`Exported "${col.name}" (Postman v2.1 JSON)`);
  };

  const handleExportBackup = () => {
    const backup = {
      exportedAt: new Date().toISOString(),
      app: 'ReqLab',
      version: '1.3.0',
      workspaces,
      collections,
      collection_versions: versions,
      environments,
      mock_servers: mocks,
      monitors,
    };
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `reqlab-workspace-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    notify('Exported full local workspace backup (.json)');
  };

  const isMacDesktop =
    typeof window !== 'undefined' &&
    Boolean((window as unknown as { reqlabDesktop?: { isDesktop?: boolean; platform?: string } }).reqlabDesktop?.isDesktop) &&
    (window as unknown as { reqlabDesktop?: { platform?: string } }).reqlabDesktop?.platform === 'darwin';

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[var(--rl-bg-canvas)] text-slate-100">
      {/* Top Studio Header (Draggable Window Bar on Electron Desktop) */}
      <header
        className={`desktop-drag-region relative z-20 flex h-12 shrink-0 items-center justify-between border-b border-[var(--rl-border)] bg-[var(--rl-bg-deep)] pr-3 gap-3 ${
          isMacDesktop ? 'pl-[84px]' : 'pl-3'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex items-center gap-2 shrink-0">
            <img
              src="/reqlab-logo.jpg"
              alt="ReqLab Logo"
              className="h-8 w-8 rounded-lg object-cover ring-1 ring-[var(--rl-accent)]/40 shadow-[0_0_14px_var(--rl-accent-glow)]"
            />
            <span className="text-sm font-bold tracking-tight text-white">ReqLab</span>
            <span className="hidden sm:inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
              <GitBranch className="w-2.5 h-2.5" /> v1.3.2 OSS
            </span>
          </div>

          {/* Workspace Switcher */}
          <div className="desktop-no-drag hidden md:flex items-center gap-1 rounded-md border border-[var(--rl-border)] bg-[var(--rl-bg-panel)] px-2 py-1">
            <Briefcase className="w-3.5 h-3.5 text-slate-400" />
            <select
              value={effectiveWorkspaceId}
              onChange={(e) => setActiveWorkspaceId(e.target.value)}
              className="bg-transparent text-xs font-medium text-slate-200 focus:outline-none cursor-pointer"
            >
              {workspaces.map((w) => (
                <option key={w.id} value={w.id} className="bg-[var(--rl-bg-panel)]">
                  {w.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleCreateWorkspace}
              className="rounded p-0.5 text-slate-400 hover:bg-slate-800 hover:text-white"
              title="New Workspace"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="desktop-no-drag flex items-center gap-2">
          {/* Live Theme Switcher */}
          <div
            className="hidden sm:flex items-center gap-1 rounded-md border border-[var(--rl-border)] bg-[var(--rl-bg-panel)] px-1.5 py-1"
            title="Switch Studio Theme"
          >
            <Palette className="w-3.5 h-3.5 text-slate-400 mr-0.5" />
            {(
              [
                { id: 'emerald', label: 'Emerald Pulse', dot: '#1ce783' },
                { id: 'ember', label: 'Ember Orange', dot: '#ff6c37' },
                { id: 'indigo', label: 'Midnight Indigo', dot: '#818cf8' },
                { id: 'daylight', label: 'Daylight Lab', dot: '#0f766e' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTheme(t.id)}
                title={t.label}
                aria-label={`Switch to ${t.label} theme`}
                className={`flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold transition cursor-pointer ${
                  theme === t.id
                    ? 'bg-[var(--rl-accent-soft)] text-[var(--rl-accent)] ring-1 ring-[var(--rl-accent)]/50'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: t.dot }} />
                <span className="hidden xl:inline">{t.id === 'emerald' ? 'Emerald' : t.id === 'ember' ? 'Ember' : t.id === 'indigo' ? 'Indigo' : 'Daylight'}</span>
              </button>
            ))}
          </div>

          {/* Active Environment Selector */}
          <div className="flex items-center gap-1.5 rounded-md border border-[var(--rl-border)] bg-[var(--rl-bg-panel)] px-2.5 py-1">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 hidden sm:inline">Env</span>
            <select
              value={activeEnv?.id || ''}
              onChange={(e) => setActiveEnvId(e.target.value)}
              className="bg-transparent text-xs font-medium text-emerald-300 focus:outline-none cursor-pointer"
            >
              {environments
                .filter((e) => e.scope === 'environment')
                .map((e) => (
                  <option key={e.id} value={e.id} className="bg-[var(--rl-bg-panel)] text-slate-200">
                    {e.name}
                  </option>
                ))}
            </select>
          </div>

          <button
            type="button"
            onClick={() => setImportOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-md border border-[var(--rl-border-strong)] bg-slate-800/80 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 transition cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5 text-[var(--rl-accent)]" />
            <span className="hidden sm:inline">Import</span>
          </button>

          <button
            type="button"
            onClick={handleExportBackup}
            title={`Local-first storage active (${storagePathHint}) — click to export JSON backup`}
            className="inline-flex items-center gap-1.5 rounded-md border border-[var(--rl-border)] bg-[var(--rl-bg-panel)] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:border-[var(--rl-accent)]/50 transition cursor-pointer"
          >
            <HardDrive className="w-3.5 h-3.5 text-[var(--rl-accent)]" />
            <span className="hidden lg:inline">{storageLabel === 'disk' ? 'Local Disk' : 'Local Mode'}</span>
            <Download className="w-3 h-3 text-slate-400" />
          </button>
        </div>
      </header>

      {/* Main Studio Body */}
      <div className="flex flex-1 overflow-hidden">
        <Sidebar
          activeSection={activeSection}
          onSelectSection={setActiveSection}
          collections={collections}
          activeRequestId={activeTab?.request.id || null}
          history={sortedHistory}
          onOpenRequest={(colId, req) => openRequestInTab(colId, req)}
          onCreateCollection={handleCreateCollection}
          onAddRequest={handleAddRequest}
          onAddFolder={handleAddFolder}
          onDeleteCollection={handleDeleteCollection}
          onDeleteNode={handleDeleteNode}
          onExportCollection={handleExportCollection}
          onOpenHistoryEntry={(entry) => openRequestInTab(null, entry.request)}
          onClearHistory={handleClearHistory}
        />

        {(activeSection === 'collections' || activeSection === 'history') && (
          <RequestBuilder
            tabs={tabs}
            activeTabId={activeTabId}
            mergedVars={mergedVars}
            onSelectTab={setActiveTabId}
            onCloseTab={handleCloseTab}
            onNewTab={handleNewTab}
            onUpdateRequest={handleUpdateRequest}
            onSend={handleSendRequest}
            onSave={handleSaveTab}
          />
        )}

        {activeSection === 'environments' && (
          <EnvironmentsView
            environments={environments}
            activeEnvId={activeEnv?.id || ''}
            onSelectActiveEnv={setActiveEnvId}
            onSaveEnvironment={handleSaveEnvironment}
            onCreateEnvironment={handleCreateEnvironment}
            onDeleteEnvironment={handleDeleteEnvironment}
          />
        )}

        {activeSection === 'runner' && (
          <CollectionRunnerView
            collections={collections}
            environments={environments}
            activeEnvId={activeEnv?.id || ''}
            globalVars={globalEnv}
          />
        )}

        {activeSection === 'mocks' && (
          <MockServersView
            mocks={mocks}
            onSaveMock={handleSaveMock}
            onCreateMock={handleCreateMock}
            onDeleteMock={handleDeleteMock}
            onTestRoute={(method, url) => {
              const req = createBlankRequest('http');
              req.method = method;
              req.url = url;
              req.name = `Mock ${method} ${url.split('/mock/')[1] || ''}`;
              openRequestInTab(null, req);
            }}
          />
        )}

        {activeSection === 'monitors' && (
          <MonitorsView
            monitors={monitors}
            monitorRuns={monitorRuns}
            collections={collections}
            environments={environments}
            onCreateMonitor={handleCreateMonitor}
            onDeleteMonitor={handleDeleteMonitor}
            onRunMonitorNow={handleRunMonitorNow}
            runningMonitorId={runningMonitorId}
          />
        )}

        {activeSection === 'versions' && (
          <VersioningView
            collections={collections}
            versions={versions}
            onCreateSnapshot={handleCreateSnapshot}
            onRollbackVersion={handleRollbackVersion}
          />
        )}

        {activeSection === 'pipelines' && (
          <PipelinesView collections={collections} environments={environments} />
        )}

        {activeSection === 'docs' && (
          <ApiDocsView
            collections={collections}
            mergedVars={mergedVars}
            onTogglePublic={handleToggleDocsPublic}
          />
        )}
      </div>

      {/* Import Modal */}
      <ImportExportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImportCollection={handleImportCollection}
        onImportCurlRequest={(req) => {
          openRequestInTab(collections[0]?.id || null, req);
          notify(`Imported cURL request: ${req.method} ${req.url}`);
        }}
      />

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-4 right-4 z-50 flex items-center gap-2 rounded-lg border px-4 py-2.5 text-xs font-medium shadow-xl ${
            toast.type === 'ok'
              ? 'border-emerald-500/40 bg-[var(--rl-bg-panel)] text-emerald-300'
              : 'border-rose-500/40 bg-[var(--rl-bg-panel)] text-rose-300'
          }`}
        >
          {toast.type === 'ok' ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
          {toast.text}
        </div>
      )}
    </div>
  );
}
