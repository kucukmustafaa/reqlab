import React, { useEffect, useMemo, useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  Upload,
  LogIn,
  LogOut,
  Plus,
  ExternalLink,
  CheckCircle2,
  AlertCircle,
  GitBranch,
  Briefcase,
  Palette,
} from 'lucide-react';
import {
  auth,
  db,
  getStandaloneUrl,
  handleFirestoreError,
  OperationType,
  signInWithGoogle,
  signOutUser,
} from './firebase';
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

export default function App() {
  const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:8080';
  const starterWorkspaces = useMemo(() => getStarterWorkspaces(), []);
  const starterEnvs = useMemo(() => getStarterEnvironments(origin), [origin]);
  const starterCols = useMemo(() => getStarterCollections(), []);
  const starterVersions = useMemo(() => getStarterVersions(starterCols[0]), [starterCols]);
  const starterMocks = useMemo(() => getStarterMockServers(), []);
  const starterMonitors = useMemo(() => getStarterMonitors(), []);

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [needsStandaloneSignIn, setNeedsStandaloneSignIn] = useState(false);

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

  // Synced cloud state (falls back to starter templates when signed out so visitors can test immediately)
  const [cloudWorkspaces, setCloudWorkspaces] = useState<WorkspaceDoc[]>([]);
  const [cloudCollections, setCloudCollections] = useState<ApiCollectionDoc[]>([]);
  const [cloudVersions, setCloudVersions] = useState<CollectionVersionDoc[]>([]);
  const [cloudEnvs, setCloudEnvs] = useState<EnvironmentDoc[]>([]);
  const [cloudMocks, setCloudMocks] = useState<MockServerDoc[]>([]);
  const [cloudMonitors, setCloudMonitors] = useState<MonitorDoc[]>([]);
  const [cloudMonitorRuns, setCloudMonitorRuns] = useState<MonitorRunDoc[]>([]);
  const [cloudHistory, setCloudHistory] = useState<HistoryEntryDoc[]>([]);

  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string>('starter-ws');
  const [activeEnvId, setActiveEnvId] = useState<string>('starter-env-demo');
  const [runningMonitorId, setRunningMonitorId] = useState<string | null>(null);

  // Initial open tab from starter collection
  const firstStarterReq = (starterCols[0].items[0].kind === 'folder'
    ? starterCols[0].items[0].items[0]
    : starterCols[0].items[0]) as ApiRequestItem;

  const [tabs, setTabs] = useState<OpenTab[]>([
    {
      tabId: 'tab_initial',
      collectionId: starterCols[0].id,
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

  // Auth listener & scoped Firestore real-time listeners (strictly gated on auth.currentUser!)
  useEffect(() => {
    let unsubs: Unsubscribe[] = [];
    const clearSubs = () => {
      for (const u of unsubs) u();
      unsubs = [];
    };

    const unsubAuth = onAuthStateChanged(auth, (currentUser) => {
      clearSubs();
      setUser(currentUser);
      setAuthReady(true);

      if (!currentUser) {
        setCloudWorkspaces([]);
        setCloudCollections([]);
        setCloudVersions([]);
        setCloudEnvs([]);
        setCloudMocks([]);
        setCloudMonitors([]);
        setCloudMonitorRuns([]);
        setCloudHistory([]);
        return;
      }

      setNeedsStandaloneSignIn(false);
      const uid = currentUser.uid;

      const subscribe = <T,>(
        colName: string,
        mapper: (id: string, data: Record<string, unknown>) => T,
        setter: React.Dispatch<React.SetStateAction<T[]>>
      ) => {
        const q = query(collection(db, colName), where('ownerId', '==', uid));
        const unsub = onSnapshot(
          q,
          (snap) => {
            const list = snap.docs.map((d) => mapper(d.id, d.data() as Record<string, unknown>));
            setter(list);
          },
          (err) => {
            try {
              handleFirestoreError(err, OperationType.LIST, colName);
            } catch {
              notify(`Sync warning on ${colName}`, 'err');
            }
          }
        );
        unsubs.push(unsub);
      };

      subscribe<WorkspaceDoc>('workspaces', (id, d) => ({
        id,
        ownerId: String(d.ownerId || ''),
        name: String(d.name || 'Workspace'),
        description: String(d.description || ''),
        type: (d.type as WorkspaceDoc['type']) || 'personal',
        isPublic: Boolean(d.isPublic),
        memberEmails: Array.isArray(d.memberEmails) ? d.memberEmails.map(String) : [],
        createdAt: Number(d.createdAt || 0),
        updatedAt: Number(d.updatedAt || 0),
      }), setCloudWorkspaces);

      subscribe<ApiCollectionDoc>('collections', (id, d) => ({
        id,
        ownerId: String(d.ownerId || ''),
        workspaceId: String(d.workspaceId || ''),
        name: String(d.name || 'Collection'),
        description: String(d.description || ''),
        version: String(d.version || '1.0.0'),
        isPublic: Boolean(d.isPublic),
        items: safeJsonParse(String(d.itemsJson || '[]'), []),
        variables: safeJsonParse(String(d.variablesJson || '[]'), []),
        auth: safeJsonParse(String(d.authJson || '{"type":"none"}'), { type: 'none' }),
        scripts: safeJsonParse(String(d.scriptsJson || '{}'), { preRequestScript: '', testScript: '' }),
        createdAt: Number(d.createdAt || 0),
        updatedAt: Number(d.updatedAt || 0),
      }), setCloudCollections);

      subscribe<CollectionVersionDoc>('collection_versions', (id, d) => ({
        id,
        ownerId: String(d.ownerId || ''),
        collectionId: String(d.collectionId || ''),
        versionTag: String(d.versionTag || 'v1.0.0'),
        branch: String(d.branch || 'main'),
        changelog: String(d.changelog || ''),
        snapshot: safeJsonParse(String(d.snapshotJson || '[]'), []),
        itemCount: Number(d.itemCount || 0),
        createdAt: Number(d.createdAt || 0),
      }), setCloudVersions);

      subscribe<EnvironmentDoc>('environments', (id, d) => ({
        id,
        ownerId: String(d.ownerId || ''),
        workspaceId: String(d.workspaceId || ''),
        name: String(d.name || 'Environment'),
        scope: (d.scope as EnvironmentDoc['scope']) || 'environment',
        variables: safeJsonParse(String(d.variablesJson || '[]'), []),
        createdAt: Number(d.createdAt || 0),
        updatedAt: Number(d.updatedAt || 0),
      }), setCloudEnvs);

      subscribe<MockServerDoc>('mock_servers', (id, d) => ({
        id,
        ownerId: String(d.ownerId || ''),
        workspaceId: String(d.workspaceId || ''),
        name: String(d.name || 'Mock Server'),
        slug: String(d.slug || 'mock'),
        description: String(d.description || ''),
        isActive: Boolean(d.isActive),
        isPublic: Boolean(d.isPublic),
        routes: safeJsonParse(String(d.routesJson || '[]'), []),
        hitCount: Number(d.hitCount || 0),
        createdAt: Number(d.createdAt || 0),
        updatedAt: Number(d.updatedAt || 0),
      }), setCloudMocks);

      subscribe<MonitorDoc>('monitors', (id, d) => ({
        id,
        ownerId: String(d.ownerId || ''),
        workspaceId: String(d.workspaceId || ''),
        collectionId: String(d.collectionId || ''),
        environmentId: String(d.environmentId || ''),
        name: String(d.name || 'Monitor'),
        cronExpression: String(d.cronExpression || '*/15 * * * *'),
        enabled: Boolean(d.enabled),
        lastStatus: (d.lastStatus as MonitorDoc['lastStatus']) || 'pending',
        lastLatencyMs: Number(d.lastLatencyMs || 0),
        lastPassRate: Number(d.lastPassRate ?? 100),
        lastRunAt: Number(d.lastRunAt || 0),
        createdAt: Number(d.createdAt || 0),
        updatedAt: Number(d.updatedAt || 0),
      }), setCloudMonitors);

      subscribe<MonitorRunDoc>('monitor_runs', (id, d) => ({
        id,
        ownerId: String(d.ownerId || ''),
        monitorId: String(d.monitorId || ''),
        status: (d.status as 'passed' | 'failed') || 'passed',
        totalRequests: Number(d.totalRequests || 0),
        passedTests: Number(d.passedTests || 0),
        failedTests: Number(d.failedTests || 0),
        avgLatencyMs: Number(d.avgLatencyMs || 0),
        results: safeJsonParse(String(d.resultsJson || '[]'), []),
        executedAt: Number(d.executedAt || 0),
      }), setCloudMonitorRuns);

      subscribe<HistoryEntryDoc>('request_history', (id, d) => ({
        id,
        ownerId: String(d.ownerId || ''),
        method: String(d.method || 'GET'),
        url: String(d.url || ''),
        status: Number(d.status || 0),
        durationMs: Number(d.durationMs || 0),
        sizeBytes: Number(d.sizeBytes || 0),
        request: safeJsonParse(String(d.requestJson || '{}'), createBlankRequest('http')),
        createdAt: Number(d.createdAt || 0),
      }), setCloudHistory);
    });

    return () => {
      clearSubs();
      unsubAuth();
    };
  }, []);

  // Effective displayed collections/environments/etc. (cloud when present, starter templates when visitor or fresh account)
  const workspaces = cloudWorkspaces.length > 0 ? cloudWorkspaces : starterWorkspaces;
  const effectiveWorkspaceId = workspaces.some((w) => w.id === activeWorkspaceId)
    ? activeWorkspaceId
    : workspaces[0].id;

  const collections = cloudCollections.length > 0 ? cloudCollections : starterCols;
  const environments = cloudEnvs.length > 0 ? cloudEnvs : starterEnvs;
  const versions = cloudVersions.length > 0 ? cloudVersions : starterVersions;
  const mocks = cloudMocks.length > 0 ? cloudMocks : starterMocks;
  const monitors = cloudMonitors.length > 0 ? cloudMonitors : starterMonitors;
  const sortedHistory = useMemo(
    () => [...cloudHistory].sort((a, b) => b.createdAt - a.createdAt),
    [cloudHistory]
  );

  const globalEnv = environments.find((e) => e.scope === 'global');
  const activeEnv = environments.find((e) => e.id === activeEnvId && e.scope === 'environment')
    || environments.find((e) => e.scope === 'environment');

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

  // Deferred Sign-In Helper: ensures authenticated Google user before writing to Firestore
  const ensureSignedIn = async (): Promise<User | null> => {
    if (auth.currentUser) return auth.currentUser;
    const res = await signInWithGoogle();
    if (res.needsStandaloneBrowser) {
      setNeedsStandaloneSignIn(true);
      notify('Popup blocked in embedded preview — open in a new tab to Sign in with Google.', 'err');
      return null;
    }
    if (!res.user) {
      notify(res.error || 'Sign-in cancelled', 'err');
      return null;
    }
    notify(`Signed in as ${res.user.email}`);
    return res.user;
  };

  const ensureUserWorkspaceId = async (u: User): Promise<string> => {
    if (cloudWorkspaces.length > 0) return effectiveWorkspaceId;
    const now = Date.now();
    try {
      const ref = await addDoc(collection(db, 'workspaces'), {
        ownerId: u.uid,
        name: 'My ReqLab Workspace',
        description: 'Personal API workspace',
        type: 'personal',
        isPublic: false,
        memberEmails: [],
        createdAt: now,
        updatedAt: now,
      });
      setActiveWorkspaceId(ref.id);
      return ref.id;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'workspaces');
    }
  };

  // --- WORKSPACE ACTIONS ---
  const handleCreateWorkspace = async () => {
    const name = window.prompt('Workspace name (e.g. Payments Team API):');
    if (!name?.trim()) return;
    const u = await ensureSignedIn();
    if (!u) return;
    const now = Date.now();
    try {
      const ref = await addDoc(collection(db, 'workspaces'), {
        ownerId: u.uid,
        name: name.trim().slice(0, 100),
        description: 'Collaborative API workspace',
        type: 'team',
        isPublic: false,
        memberEmails: [],
        createdAt: now,
        updatedAt: now,
      });
      setActiveWorkspaceId(ref.id);
      notify(`Workspace "${name.trim()}" created`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'workspaces');
    }
  };

  // --- COLLECTION ACTIONS ---
  const persistCollection = async (u: User, col: ApiCollectionDoc, forceCreate = false): Promise<string> => {
    const wsId = await ensureUserWorkspaceId(u);
    const now = Date.now();
    const payload = {
      ownerId: u.uid,
      workspaceId: col.workspaceId && !col.workspaceId.startsWith('starter-') ? col.workspaceId : wsId,
      name: col.name.slice(0, 120),
      description: (col.description || '').slice(0, 1000),
      version: col.version || '1.0.0',
      isPublic: Boolean(col.isPublic),
      itemsJson: JSON.stringify(col.items || []),
      variablesJson: JSON.stringify(col.variables || []),
      authJson: JSON.stringify(col.auth || { type: 'none' }),
      scriptsJson: JSON.stringify(col.scripts || { preRequestScript: '', testScript: '' }),
      updatedAt: now,
    };

    try {
      if (forceCreate || col.id.startsWith('starter-') || !cloudCollections.some((c) => c.id === col.id)) {
        const ref = await addDoc(collection(db, 'collections'), { ...payload, createdAt: now });
        return ref.id;
      }
      await updateDoc(doc(db, 'collections', col.id), payload);
      return col.id;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `collections/${col.id}`);
    }
  };

  const handleCreateCollection = async () => {
    const name = window.prompt('New Collection name:', 'Payments API');
    if (!name?.trim()) return;
    const u = await ensureSignedIn();
    if (!u) return;
    const blankReq = createBlankRequest('http');
    const now = Date.now();
    const newId = await persistCollection(
      u,
      {
        id: 'starter-new',
        ownerId: u.uid,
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
    const u = await ensureSignedIn();
    if (!u) return;
    const req = createBlankRequest('http');
    const nextItems = folderId ? addRequestToFolder(col.items, folderId, req) : [...col.items, req];
    const savedId = await persistCollection(u, { ...col, items: nextItems });
    openRequestInTab(savedId, req);
    notify('Request added to collection');
  };

  const handleAddFolder = async (colId: string) => {
    const folderName = window.prompt('Folder name:', 'Authentication');
    if (!folderName?.trim()) return;
    const col = collections.find((c) => c.id === colId);
    if (!col) return;
    const u = await ensureSignedIn();
    if (!u) return;
    const nextItems: CollectionNode[] = [
      ...col.items,
      { id: `fld_${Math.random().toString(36).slice(2, 9)}`, kind: 'folder', name: folderName.trim(), items: [] },
    ];
    await persistCollection(u, { ...col, items: nextItems });
    notify(`Folder "${folderName.trim()}" added`);
  };

  const handleDeleteCollection = async (colId: string) => {
    if (colId.startsWith('starter-')) {
      notify('Sign in and create your own collections to delete or customize.', 'err');
      return;
    }
    const u = await ensureSignedIn();
    if (!u) return;
    try {
      await deleteDoc(doc(db, 'collections', colId));
      notify('Collection deleted');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `collections/${colId}`);
    }
  };

  const handleDeleteNode = async (colId: string, nodeId: string) => {
    const col = collections.find((c) => c.id === colId);
    if (!col) return;
    const u = await ensureSignedIn();
    if (!u) return;
    const nextItems = deleteNodeInTree(col.items, nodeId);
    await persistCollection(u, { ...col, items: nextItems });
    notify('Item removed');
  };

  const handleImportCollection = async (
    parsed: Omit<ApiCollectionDoc, 'id' | 'ownerId' | 'workspaceId' | 'createdAt' | 'updatedAt' | 'isPublic'>
  ) => {
    const u = await ensureSignedIn();
    if (!u) return;
    const now = Date.now();
    await persistCollection(
      u,
      {
        ...parsed,
        id: 'starter-import',
        ownerId: u.uid,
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
    const tabId = `tab_${Math.random().toString(36).slice(2, 9)}`;
    setTabs((prev) => [...prev, { tabId, collectionId, request: structuredClone(req), response: null, isDirty: false, isSending: false }]);
    setActiveTabId(tabId);
  };

  const handleNewTab = (protocol: RequestProtocol = 'http') => {
    const req = createBlankRequest(protocol);
    const tabId = `tab_${Math.random().toString(36).slice(2, 9)}`;
    setTabs((prev) => [...prev, { tabId, collectionId: collections[0]?.id || null, request: req, response: null, isDirty: true, isSending: false }]);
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
    const u = await ensureSignedIn();
    if (!u) return;

    const targetCol = collections.find((c) => c.id === tab.collectionId) || collections[0];
    const replaced = replaceNodeInTree(targetCol.items, tab.request);
    const nextItems = replaced.found ? replaced.nodes : [...targetCol.items, tab.request];
    const savedColId = await persistCollection(u, { ...targetCol, items: nextItems });
    setTabs((prev) => prev.map((t) => (t.tabId === tabId ? { ...t, collectionId: savedColId, isDirty: false } : t)));
    notify(`Saved "${tab.request.name}"`);
  };

  const handleSendRequest = async (tabId: string) => {
    const tab = tabs.find((t) => t.tabId === tabId);
    if (!tab) return;

    setTabs((prev) => prev.map((t) => (t.tabId === tabId ? { ...t, isSending: true } : t)));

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

    try {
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
              ? {
                  ...t,
                  isSending: false,
                  response: {
                    ...data,
                    consoleLogs: preResult.consoleLogs,
                  },
                }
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

      // 3. Persist execution history when user is authenticated
      if (auth.currentUser) {
        addDoc(collection(db, 'request_history'), {
          ownerId: auth.currentUser.uid,
          method: payload.method,
          url: payload.url.slice(0, 2048),
          status: Number(data.status || 0),
          durationMs: Number(data.durationMs || 0),
          sizeBytes: Number(data.sizeBytes || 0),
          requestJson: JSON.stringify(req).slice(0, 95000),
          createdAt: Date.now(),
        }).catch(() => {});
      }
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
    const u = await ensureSignedIn();
    if (!u) return;
    const wsId = await ensureUserWorkspaceId(u);
    const now = Date.now();
    const payload = {
      ownerId: u.uid,
      workspaceId: env.workspaceId && !env.workspaceId.startsWith('starter-') ? env.workspaceId : wsId,
      name: env.name.slice(0, 100),
      scope: env.scope,
      variablesJson: JSON.stringify(env.variables || []),
      updatedAt: now,
    };
    try {
      if (env.id.startsWith('starter-') || !cloudEnvs.some((e) => e.id === env.id)) {
        const ref = await addDoc(collection(db, 'environments'), { ...payload, createdAt: now });
        if (env.scope === 'environment') setActiveEnvId(ref.id);
      } else {
        await updateDoc(doc(db, 'environments', env.id), payload);
      }
      notify(`Saved environment "${env.name}"`);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `environments/${env.id}`);
    }
  };

  const handleCreateEnvironment = async (name: string) => {
    const u = await ensureSignedIn();
    if (!u) return;
    const wsId = await ensureUserWorkspaceId(u);
    const now = Date.now();
    try {
      const ref = await addDoc(collection(db, 'environments'), {
        ownerId: u.uid,
        workspaceId: wsId,
        name: name.slice(0, 100),
        scope: 'environment',
        variablesJson: JSON.stringify([{ id: 'v1', key: 'baseUrl', value: origin, enabled: true, secret: false }]),
        createdAt: now,
        updatedAt: now,
      });
      setActiveEnvId(ref.id);
      notify(`Created environment "${name}"`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'environments');
    }
  };

  const handleDeleteEnvironment = async (id: string) => {
    if (id.startsWith('starter-')) return;
    const u = await ensureSignedIn();
    if (!u) return;
    try {
      await deleteDoc(doc(db, 'environments', id));
      notify('Environment deleted');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `environments/${id}`);
    }
  };

  // --- MOCK SERVER ACTIONS ---
  const handleSaveMock = async (mock: MockServerDoc) => {
    const u = await ensureSignedIn();
    if (!u) return;
    const wsId = await ensureUserWorkspaceId(u);
    const now = Date.now();
    const safeSlug = (mock.slug || 'mock-api')
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, '-')
      .replace(/^-+/, 'm-')
      .slice(0, 64);
    const isExisting = !mock.id.startsWith('starter-') && cloudMocks.some((m) => m.id === mock.id);
    const payload = {
      ownerId: u.uid,
      workspaceId: mock.workspaceId && !mock.workspaceId.startsWith('starter-') ? mock.workspaceId : wsId,
      name: mock.name.slice(0, 100),
      slug: isExisting ? mock.id : safeSlug,
      description: (mock.description || '').slice(0, 500),
      isActive: Boolean(mock.isActive),
      isPublic: Boolean(mock.isPublic),
      routesJson: JSON.stringify(mock.routes || []),
      updatedAt: now,
    };
    try {
      if (!isExisting) {
        // Key document ID by unique slug so no other user can claim the same /mock/:slug endpoint
        await setDoc(doc(db, 'mock_servers', safeSlug), { ...payload, hitCount: 0, createdAt: now });
      } else {
        await updateDoc(doc(db, 'mock_servers', mock.id), payload);
      }
      notify(`Mock Server live at /mock/${payload.slug}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `mock_servers/${payload.slug}`);
    }
  };

  const handleCreateMock = async () => {
    const u = await ensureSignedIn();
    if (!u) return;
    const wsId = await ensureUserWorkspaceId(u);
    const slug = `api-${Math.random().toString(36).slice(2, 8)}`;
    const now = Date.now();
    try {
      await setDoc(doc(db, 'mock_servers', slug), {
        ownerId: u.uid,
        workspaceId: wsId,
        name: `Mock Server (${slug})`,
        slug,
        description: 'Hosted live mock server',
        isActive: true,
        isPublic: true,
        routesJson: JSON.stringify([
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
        ]),
        hitCount: 0,
        createdAt: now,
        updatedAt: now,
      });
      notify(`Created live mock server /mock/${slug}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `mock_servers/${slug}`);
    }
  };

  const handleDeleteMock = async (id: string) => {
    if (id.startsWith('starter-')) return;
    const u = await ensureSignedIn();
    if (!u) return;
    try {
      await deleteDoc(doc(db, 'mock_servers', id));
      notify('Mock server deleted');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `mock_servers/${id}`);
    }
  };

  // --- MONITOR ACTIONS ---
  const handleCreateMonitor = async (
    mon: Omit<MonitorDoc, 'id' | 'ownerId' | 'workspaceId' | 'createdAt' | 'updatedAt'>
  ) => {
    const u = await ensureSignedIn();
    if (!u) return;
    const wsId = await ensureUserWorkspaceId(u);

    // Ensure linked collection is saved in cloud first if it's a starter template
    let targetColId = mon.collectionId;
    if (targetColId.startsWith('starter-')) {
      const col = collections.find((c) => c.id === targetColId) || collections[0];
      targetColId = await persistCollection(u, col, true);
    }

    const now = Date.now();
    try {
      await addDoc(collection(db, 'monitors'), {
        ...mon,
        collectionId: targetColId,
        environmentId: mon.environmentId.startsWith('starter-') ? '' : mon.environmentId,
        ownerId: u.uid,
        workspaceId: wsId,
        createdAt: now,
        updatedAt: now,
      });
      notify(`Monitor "${mon.name}" created`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'monitors');
    }
  };

  const handleDeleteMonitor = async (id: string) => {
    if (id.startsWith('starter-')) return;
    const u = await ensureSignedIn();
    if (!u) return;
    try {
      await deleteDoc(doc(db, 'monitors', id));
      notify('Monitor deleted');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `monitors/${id}`);
    }
  };

  const handleRunMonitorNow = async (monitorId: string) => {
    const u = await ensureSignedIn();
    if (!u) return;
    if (monitorId.startsWith('starter-')) {
      notify('Create a saved monitor first to trigger server-side runs.', 'err');
      return;
    }
    setRunningMonitorId(monitorId);
    try {
      const token = await u.getIdToken();
      const res = await fetch('/api/monitors/run', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ monitorId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Monitor run failed');
      notify(`Monitor run ${data.status.toUpperCase()}: ${data.passedTests} passed, ${data.failedTests} failed (${data.avgLatencyMs}ms)`);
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
    const u = await ensureSignedIn();
    if (!u) return;
    const nextVer = bumpSemver(col.version, releaseType);
    const savedColId = await persistCollection(u, { ...col, version: nextVer });
    const flatCount = flattenCollectionItems(col.items).length;
    try {
      await addDoc(collection(db, 'collection_versions'), {
        ownerId: u.uid,
        collectionId: savedColId,
        versionTag: `v${nextVer}`,
        branch: branch.slice(0, 64),
        changelog: changelog.slice(0, 2000),
        snapshotJson: JSON.stringify(col.items),
        itemCount: flatCount,
        createdAt: Date.now(),
      });
      notify(`Published snapshot v${nextVer} on ${branch}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'collection_versions');
    }
  };

  const handleRollbackVersion = async (col: ApiCollectionDoc, ver: CollectionVersionDoc) => {
    const u = await ensureSignedIn();
    if (!u) return;
    await persistCollection(u, { ...col, items: ver.snapshot, version: ver.versionTag.replace(/^v/, '') });
    notify(`Restored "${col.name}" to ${ver.versionTag}`);
  };

  const handleClearHistory = async () => {
    if (!auth.currentUser) return;
    for (const h of cloudHistory.slice(0, 25)) {
      await deleteDoc(doc(db, 'request_history', h.id)).catch(() => {});
    }
    notify('History cleared');
  };

  const handleToggleDocsPublic = async (col: ApiCollectionDoc) => {
    const u = await ensureSignedIn();
    if (!u) return;
    await persistCollection(u, { ...col, isPublic: !col.isPublic });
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

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[var(--rl-bg-canvas)] text-slate-100">
      {/* Top Studio Header */}
      <header className="flex h-12 shrink-0 items-center justify-between border-b border-[var(--rl-border)] bg-[var(--rl-bg-deep)] px-3 gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex items-center gap-2 shrink-0">
            <img
              src="/reqlab-logo.jpg"
              alt="ReqLab Logo"
              className="h-8 w-8 rounded-lg object-cover ring-1 ring-[var(--rl-accent)]/40 shadow-[0_0_14px_var(--rl-accent-glow)]"
            />
            <span className="text-sm font-bold tracking-tight text-white">ReqLab</span>
            <span className="hidden sm:inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
              <GitBranch className="w-2.5 h-2.5" /> v1.2.0 OSS
            </span>
          </div>

          {/* Workspace Switcher */}
          <div className="hidden md:flex items-center gap-1 rounded-md border border-[var(--rl-border)] bg-[var(--rl-bg-panel)] px-2 py-1">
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

        <div className="flex items-center gap-2">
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
            className="inline-flex items-center gap-1.5 rounded-md border border-[var(--rl-border-strong)] bg-slate-800/80 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 transition"
          >
            <Upload className="w-3.5 h-3.5 text-[var(--rl-accent)]" />
            <span className="hidden sm:inline">Import</span>
          </button>

          {authReady && !user ? (
            <button
              type="button"
              onClick={() => ensureSignedIn()}
              className="inline-flex items-center gap-1.5 rounded-md bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 hover:bg-slate-100 transition cursor-pointer"
            >
              <LogIn className="w-3.5 h-3.5" /> Sign in with Google
            </button>
          ) : user ? (
            <div className="flex items-center gap-2 rounded-md border border-[var(--rl-border)] bg-[var(--rl-bg-panel)] pl-2 pr-1.5 py-1">
              {user.photoURL ? (
                <img src={user.photoURL} alt={user.displayName || 'User'} className="h-5 w-5 rounded-full" />
              ) : (
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[var(--rl-accent)] text-[10px] font-bold">
                  {(user.email || 'U')[0].toUpperCase()}
                </span>
              )}
              <span className="hidden lg:inline text-xs text-slate-300 max-w-[140px] truncate">{user.email}</span>
              <button
                type="button"
                onClick={() => signOutUser()}
                className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-rose-400"
                title="Sign out"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : null}
        </div>
      </header>

      {/* Embedded Preview Sign-In Fallback Banner */}
      {needsStandaloneSignIn && (
        <div className="flex items-center justify-between bg-amber-500/15 border-b border-amber-500/30 px-4 py-2 text-xs text-amber-200">
          <span>Google Sign-In popup cannot run inside an embedded preview frame.</span>
          <a
            href={getStandaloneUrl()}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded bg-amber-500 px-3 py-1 font-semibold text-slate-950 hover:bg-amber-400"
          >
            <ExternalLink className="w-3.5 h-3.5" /> Open in Browser to Sign In
          </a>
        </div>
      )}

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
            monitorRuns={cloudMonitorRuns}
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

function safeJsonParse<T>(str: string, fallback: T): T {
  try {
    return JSON.parse(str) as T;
  } catch {
    return fallback;
  }
}

// Keep unused setDoc imported only if needed
void setDoc;
