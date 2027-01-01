/**
 * ReqLab Local-First Persistent Disk Store
 *
 * Zero-dependency atomic JSON storage under REQLAB_DATA_DIR (defaults to ~/.reqlab).
 * Persists workspaces, collections, semantic versions, environments, live mock servers,
 * API monitors, monitor runs, and request history cleanly across CLI, Desktop, and Docker restarts.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const DEFAULT_STATE = () => ({
  version: 1,
  workspaces: [],
  collections: [],
  collection_versions: [],
  environments: [],
  mock_servers: [],
  monitors: [],
  monitor_runs: [],
  request_history: [],
  updatedAt: 0,
});

function sanitizeState(raw) {
  const base = DEFAULT_STATE();
  if (!raw || typeof raw !== 'object') return base;
  const pickArr = (key, max) => (Array.isArray(raw[key]) ? raw[key].slice(0, max) : []);
  return {
    version: 1,
    workspaces: pickArr('workspaces', 100),
    collections: pickArr('collections', 500),
    collection_versions: pickArr('collection_versions', 1000),
    environments: pickArr('environments', 200),
    mock_servers: pickArr('mock_servers', 300),
    monitors: pickArr('monitors', 200),
    monitor_runs: pickArr('monitor_runs', 500),
    request_history: pickArr('request_history', 300),
    updatedAt: Number(raw.updatedAt) || Date.now(),
  };
}

export function createLocalStore(options = {}) {
  const explicitDir = options.dataDir || process.env.REQLAB_DATA_DIR;
  const inMemoryOnly = !explicitDir && (options.memoryOnly || process.env.NODE_ENV === 'test');
  const dataDir = inMemoryOnly ? null : path.resolve(explicitDir || path.join(os.homedir(), '.reqlab'));
  const stateFile = dataDir ? path.join(dataDir, 'workspace-state.json') : null;

  let memoryState = null;

  function ensureDir() {
    if (!dataDir) return;
    fs.mkdirSync(dataDir, { recursive: true });
  }

  function loadState() {
    if (inMemoryOnly) {
      return memoryState ? structuredClone(memoryState) : null;
    }
    try {
      if (!stateFile || !fs.existsSync(stateFile)) return null;
      const parsed = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
      return sanitizeState(parsed);
    } catch {
      return null;
    }
  }

  function saveState(nextRaw) {
    const sanitized = sanitizeState({ ...nextRaw, updatedAt: Date.now() });
    if (inMemoryOnly) {
      memoryState = structuredClone(sanitized);
      return sanitized;
    }
    ensureDir();
    const tmpFile = `${stateFile}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(sanitized, null, 2), 'utf8');
    fs.renameSync(tmpFile, stateFile);
    return sanitized;
  }

  function getOrInitState() {
    return loadState() || DEFAULT_STATE();
  }

  function getMockBySlug(slug) {
    const target = String(slug || '').toLowerCase();
    const state = getOrInitState();
    return state.mock_servers.find((m) => String(m.slug || m.id || '').toLowerCase() === target) || null;
  }

  function incrementMockHit(slug) {
    const target = String(slug || '').toLowerCase();
    const state = loadState();
    if (!state) return;
    let changed = false;
    state.mock_servers = state.mock_servers.map((m) => {
      if (String(m.slug || m.id || '').toLowerCase() === target) {
        changed = true;
        return { ...m, hitCount: (Number(m.hitCount) || 0) + 1 };
      }
      return m;
    });
    if (changed) saveState(state);
  }

  function getMonitor(monitorId) {
    const state = getOrInitState();
    return state.monitors.find((m) => m.id === monitorId) || null;
  }

  function getCollection(collectionId) {
    const state = getOrInitState();
    return state.collections.find((c) => c.id === collectionId) || null;
  }

  function getEnvironment(environmentId) {
    if (!environmentId) return null;
    const state = getOrInitState();
    return state.environments.find((e) => e.id === environmentId) || null;
  }

  function appendMonitorRun(runDoc, monitorPatch) {
    const state = getOrInitState();
    state.monitor_runs = [runDoc, ...state.monitor_runs].slice(0, 500);
    state.monitors = state.monitors.map((m) =>
      m.id === runDoc.monitorId ? { ...m, ...monitorPatch } : m
    );
    saveState(state);
    return runDoc;
  }

  return {
    dataDir,
    stateFile,
    inMemoryOnly,
    loadState,
    saveState,
    getMockBySlug,
    incrementMockHit,
    getMonitor,
    getCollection,
    getEnvironment,
    appendMonitorRun,
  };
}
