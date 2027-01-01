import React, { useMemo, useState } from 'react';
import {
  Play,
  Plus,
  Trash2,
  Save,
  Copy,
  Check,
  Server,
  Activity,
  GitBranch,
  RotateCcw,
  Workflow,
  BookOpen,
  Download,
  CheckCircle2,
  XCircle,
  ExternalLink,
  RefreshCw,
  Variable,
  GitCompare,
  Sparkles,
  Globe,
  Lock,
} from 'lucide-react';
import type {
  ApiCollectionDoc,
  ApiRequestItem,
  CollectionVersionDoc,
  EnvironmentDoc,
  MockRoute,
  MockServerDoc,
  MonitorDoc,
  MonitorRunDoc,
  TestResultItem,
} from '../types';
import { KeyValueEditor } from './KeyValueEditor';
import { methodBadgeColor } from './Sidebar';
import {
  bumpSemver,
  diffCollectionSnapshots,
  flattenCollectionItems,
  mergeVariables,
  prepareRequestPayload,
  runScript,
} from '../../shared/engine.mjs';
import { exportOpenApi, exportPostmanV21, parseDataFile } from '../../shared/importers.mjs';
import { generateCodeSnippet, generateMarkdownDocs, generatePipelineConfig } from '../../shared/codegen.mjs';
import { executeViaProxyOrBrowser } from '../lib/executeHttp';

function downloadFile(filename: string, content: string, mime = 'application/json') {
  const blob = new Blob([content], { type: mime });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
}

// ---------------------------------------------------------------------------
// 1. ENVIRONMENTS & GLOBALS VAULT
// ---------------------------------------------------------------------------
export const EnvironmentsView: React.FC<{
  environments: EnvironmentDoc[];
  activeEnvId: string;
  onSelectActiveEnv: (id: string) => void;
  onSaveEnvironment: (env: EnvironmentDoc) => Promise<void>;
  onCreateEnvironment: (name: string) => Promise<void>;
  onDeleteEnvironment: (id: string) => Promise<void>;
}> = ({
  environments,
  activeEnvId,
  onSelectActiveEnv,
  onSaveEnvironment,
  onCreateEnvironment,
  onDeleteEnvironment,
}) => {
  const [selectedId, setSelectedId] = useState(environments[0]?.id || '');
  const [newName, setNewName] = useState('');
  const selected = environments.find((e) => e.id === selectedId) || environments[0];
  const [draft, setDraft] = useState<EnvironmentDoc | null>(null);

  const current = draft && draft.id === selected?.id ? draft : selected;

  return (
    <div className="flex flex-1 overflow-hidden bg-[var(--rl-bg-canvas)]">
      <div className="w-64 border-r border-[var(--rl-border)] bg-[var(--rl-bg-panel)] flex flex-col">
        <div className="p-3 border-b border-[var(--rl-border)] space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
            <Variable className="w-4 h-4 text-[var(--rl-accent)]" /> Environments & Vault
          </div>
          <div className="flex gap-1.5">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="New environment..."
              className="flex-1 rounded border border-[var(--rl-border-strong)] bg-[var(--rl-bg-canvas)] px-2 py-1 text-xs text-slate-200 focus:border-[var(--rl-accent)] focus:outline-none"
            />
            <button
              type="button"
              onClick={async () => {
                if (!newName.trim()) return;
                await onCreateEnvironment(newName.trim());
                setNewName('');
              }}
              className="rounded bg-[var(--rl-accent)] px-2.5 py-1 text-xs font-bold text-[var(--rl-accent-fg)] hover:bg-[var(--rl-accent-hover)]"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {environments.map((env) => (
            <div
              key={env.id}
              onClick={() => { setSelectedId(env.id); setDraft(null); }}
              className={`group flex items-center justify-between rounded-md px-2.5 py-2 text-xs cursor-pointer ${
                current?.id === env.id ? 'bg-[var(--rl-accent-soft)] text-white border border-[var(--rl-accent)]/40' : 'text-slate-300 hover:bg-slate-800/60'
              }`}
            >
              <div className="min-w-0">
                <p className="font-semibold truncate">{env.name}</p>
                <p className="text-[10px] text-slate-500">
                  {env.scope === 'global' ? 'Global Scope' : 'Environment'} · {env.variables.length} vars
                </p>
              </div>
              <div className="flex items-center gap-1">
                {env.scope !== 'global' && activeEnvId === env.id && (
                  <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[9px] font-bold text-emerald-300">ACTIVE</span>
                )}
                {env.scope !== 'global' && (
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); onDeleteEnvironment(env.id); }}
                    className="hidden group-hover:block p-1 text-slate-500 hover:text-rose-400"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-6">
        {current ? (
          <div className="max-w-4xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <input
                  type="text"
                  value={current.name}
                  onChange={(e) => setDraft({ ...current, name: e.target.value })}
                  className="bg-transparent text-lg font-bold text-white focus:bg-slate-900 rounded px-1 focus:outline-none"
                />
                <p className="text-xs text-slate-400">
                  Reference variables anywhere with <code className="text-[var(--rl-secondary)]">{'{{variableName}}'}</code>. Mark tokens as Secret to mask them.
                </p>
              </div>
              <div className="flex items-center gap-2">
                {current.scope !== 'global' && (
                  <button
                    type="button"
                    onClick={() => onSelectActiveEnv(current.id)}
                    className={`rounded-md border px-3 py-1.5 text-xs font-semibold ${
                      activeEnvId === current.id
                        ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                        : 'border-[var(--rl-border-strong)] bg-slate-800 text-slate-200 hover:bg-slate-700'
                    }`}
                  >
                    {activeEnvId === current.id ? 'Active Environment' : 'Set as Active'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onSaveEnvironment(current)}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[var(--rl-accent)] px-4 py-1.5 text-xs font-bold text-[var(--rl-accent-fg)] hover:bg-[var(--rl-accent-hover)]"
                >
                  <Save className="w-3.5 h-3.5" /> Save Variables
                </button>
              </div>
            </div>

            <KeyValueEditor
              items={current.variables}
              onChange={(variables) => setDraft({ ...current, variables })}
              keyPlaceholder="Variable Name"
              valuePlaceholder="Value"
              allowSecret={true}
            />
          </div>
        ) : (
          <p className="text-sm text-slate-500">Select or create an environment.</p>
        )}
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// 2. COLLECTION RUNNER (DATA-DRIVEN PRO AUTOMATION)
// ---------------------------------------------------------------------------
interface RunnerExecution {
  iteration: number;
  name: string;
  method: string;
  url: string;
  status: number;
  durationMs: number;
  error: string | null;
  tests: TestResultItem[];
}

export const CollectionRunnerView: React.FC<{
  collections: ApiCollectionDoc[];
  environments: EnvironmentDoc[];
  activeEnvId: string;
  globalVars: EnvironmentDoc | undefined;
}> = ({ collections, environments, activeEnvId, globalVars }) => {
  const [colId, setColId] = useState(collections[0]?.id || '');
  const [envId, setEnvId] = useState(activeEnvId || environments.find((e) => e.scope === 'environment')?.id || '');
  const [iterations, setIterations] = useState(1);
  const [delayMs, setDelayMs] = useState(100);
  const [bail, setBail] = useState(false);
  const [dataText, setDataText] = useState('');
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [results, setResults] = useState<RunnerExecution[]>([]);

  const selectedCol = collections.find((c) => c.id === colId) || collections[0];
  const flatRequests = useMemo(
    () => (selectedCol ? flattenCollectionItems(selectedCol.items) as ApiRequestItem[] : []),
    [selectedCol]
  );

  const runCollection = async () => {
    if (!selectedCol) return;
    setRunning(true);
    setResults([]);
    setProgress(0);

    let dataRows: Record<string, string>[] = [{}];
    if (dataText.trim()) {
      try {
        const parsed = parseDataFile(dataText);
        if (parsed.length > 0) dataRows = parsed;
      } catch {
        // ignore invalid data
      }
    }

    const activeEnv = environments.find((e) => e.id === envId);
    const envMap = new Map((activeEnv?.variables || []).map((v) => [v.key, { ...v }]));
    const httpRequests = flatRequests.filter((r) => r.protocol !== 'ws' && r.protocol !== 'sse');
    const totalSteps = Math.max(1, httpRequests.length * iterations);
    let doneSteps = 0;
    const collected: RunnerExecution[] = [];

    for (let iter = 0; iter < iterations; iter++) {
      const iterRow = dataRows[iter % dataRows.length] || {};
      let stopped = false;

      for (const req of httpRequests) {
        const vars = mergeVariables({
          globals: globalVars?.variables || [],
          collection: selectedCol.variables || [],
          environment: [...envMap.values()],
          iteration: iterRow,
        });

        const pre = runScript(req.preRequestScript, { request: req, vars, iterationData: iterRow });
        for (const [k, v] of Object.entries(pre.envMutations)) {
          if (v === null) envMap.delete(k);
          else envMap.set(k, { id: k, key: k, value: String(v), enabled: true });
        }

        const updatedVars = mergeVariables({
          globals: globalVars?.variables || [],
          collection: selectedCol.variables || [],
          environment: [...envMap.values()],
          iteration: iterRow,
        });
        const payload = prepareRequestPayload(req, updatedVars, selectedCol.auth);

        let status = 0;
        let durationMs = 0;
        let error: string | null = null;
        let tests: TestResultItem[] = [];

        try {
          const data = await executeViaProxyOrBrowser({
            method: payload.method,
            url: payload.url,
            headers: payload.headers,
            body: payload.body,
          });
          if (data.error) {
            error = data.error;
            durationMs = data.durationMs || 0;
          } else {
            status = data.status;
            durationMs = data.durationMs;
            const post = runScript(req.testScript, {
              request: payload,
              response: data,
              vars: updatedVars,
              iterationData: iterRow,
            });
            tests = post.testResults;
            if (post.error) error = post.error;
            for (const [k, v] of Object.entries(post.envMutations)) {
              if (v === null) envMap.delete(k);
              else envMap.set(k, { id: k, key: k, value: String(v), enabled: true });
            }
          }
        } catch (err) {
          error = err instanceof Error ? err.message : String(err);
        }

        const entry: RunnerExecution = {
          iteration: iter + 1,
          name: req.name,
          method: payload.method,
          url: payload.url,
          status,
          durationMs,
          error,
          tests,
        };
        collected.push(entry);
        setResults([...collected]);

        doneSteps++;
        setProgress(Math.round((doneSteps / totalSteps) * 100));

        if (bail && (error || tests.some((t) => !t.passed))) {
          stopped = true;
          break;
        }
        if (delayMs > 0) {
          await new Promise((r) => setTimeout(r, delayMs));
        }
      }
      if (stopped) break;
    }

    setRunning(false);
  };

  const totalPassed = results.reduce((acc, r) => acc + r.tests.filter((t) => t.passed).length, 0);
  const totalFailed = results.reduce((acc, r) => acc + r.tests.filter((t) => !t.passed).length, 0);
  const avgMs = results.length ? Math.round(results.reduce((a, r) => a + r.durationMs, 0) / results.length) : 0;

  return (
    <div className="flex-1 overflow-y-auto bg-[var(--rl-bg-canvas)] p-6">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-bold text-white flex items-center gap-2">
              <Play className="w-5 h-5 text-[var(--rl-accent)]" /> Collection Runner & Data-Driven Testing
            </h1>
            <p className="text-xs text-slate-400">
              Execute entire collections sequentially with iterations, delays, CSV/JSON datasets, and pm.test assertions.
            </p>
          </div>
          {results.length > 0 && (
            <button
              type="button"
              onClick={() => downloadFile(`reqlab-run-${Date.now()}.json`, JSON.stringify({ collection: selectedCol?.name, totalPassed, totalFailed, avgMs, results }, null, 2))}
              className="inline-flex items-center gap-1.5 rounded-md border border-[var(--rl-border-strong)] bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
            >
              <Download className="w-3.5 h-3.5" /> Export Report JSON
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 rounded-xl border border-[var(--rl-border)] bg-[var(--rl-bg-panel)] p-4">
          <div>
            <label className="block text-[11px] uppercase tracking-wider text-slate-400 mb-1">Collection</label>
            <select
              value={selectedCol?.id || ''}
              onChange={(e) => setColId(e.target.value)}
              className="w-full rounded border border-[var(--rl-border-strong)] bg-[var(--rl-bg-canvas)] px-2.5 py-2 text-xs text-slate-100"
            >
              {collections.map((c) => (
                <option key={c.id} value={c.id}>{c.name} (v{c.version})</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] uppercase tracking-wider text-slate-400 mb-1">Environment</label>
            <select
              value={envId}
              onChange={(e) => setEnvId(e.target.value)}
              className="w-full rounded border border-[var(--rl-border-strong)] bg-[var(--rl-bg-canvas)] px-2.5 py-2 text-xs text-slate-100"
            >
              <option value="">No Environment</option>
              {environments.filter((e) => e.scope === 'environment').map((e) => (
                <option key={e.id} value={e.id}>{e.name}</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] uppercase tracking-wider text-slate-400 mb-1">Iterations</label>
              <input
                type="number"
                min={1}
                max={25}
                value={iterations}
                onChange={(e) => setIterations(Math.max(1, Math.min(25, Number(e.target.value) || 1)))}
                className="w-full rounded border border-[var(--rl-border-strong)] bg-[var(--rl-bg-canvas)] px-2.5 py-2 text-xs text-slate-100"
              />
            </div>
            <div>
              <label className="block text-[11px] uppercase tracking-wider text-slate-400 mb-1">Delay (ms)</label>
              <input
                type="number"
                min={0}
                max={5000}
                value={delayMs}
                onChange={(e) => setDelayMs(Math.max(0, Number(e.target.value) || 0))}
                className="w-full rounded border border-[var(--rl-border-strong)] bg-[var(--rl-bg-canvas)] px-2.5 py-2 text-xs text-slate-100"
              />
            </div>
          </div>
          <div className="flex flex-col justify-between">
            <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer pt-1">
              <input type="checkbox" checked={bail} onChange={(e) => setBail(e.target.checked)} className="accent-[var(--rl-accent)]" />
              Stop on first failure (Bail)
            </label>
            <button
              type="button"
              disabled={running || !selectedCol}
              onClick={runCollection}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[var(--rl-accent)] px-4 py-2 text-xs font-bold text-[var(--rl-accent-fg)] hover:bg-[var(--rl-accent-hover)] disabled:opacity-50"
            >
              <Play className="w-3.5 h-3.5" /> {running ? `Running (${progress}%)...` : `Run ${flatRequests.length} Requests`}
            </button>
          </div>
        </div>

        <details className="rounded-xl border border-[var(--rl-border)] bg-[var(--rl-bg-panel)] p-3">
          <summary className="cursor-pointer text-xs font-semibold text-slate-300">
            Optional Iteration Data File (JSON array or CSV)
          </summary>
          <textarea
            value={dataText}
            onChange={(e) => setDataText(e.target.value)}
            rows={4}
            placeholder={'[{"envName":"staging"},{"envName":"production"}]\n-- or CSV --\nenvName\nstaging\nproduction'}
            className="mt-2 w-full rounded border border-[var(--rl-border)] bg-[var(--rl-bg-canvas)] p-2.5 font-mono text-xs text-slate-200 focus:border-[var(--rl-accent)] focus:outline-none"
          />
        </details>

        {results.length > 0 && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <div className="rounded-lg border border-[var(--rl-border)] bg-[var(--rl-bg-panel)] p-3">
                <p className="text-[11px] text-slate-400">Requests Executed</p>
                <p className="text-xl font-bold text-white">{results.length}</p>
              </div>
              <div className="rounded-lg border border-emerald-500/30 bg-emerald-950/20 p-3">
                <p className="text-[11px] text-emerald-300">Tests Passed</p>
                <p className="text-xl font-bold text-emerald-400">{totalPassed}</p>
              </div>
              <div className="rounded-lg border border-rose-500/30 bg-rose-950/20 p-3">
                <p className="text-[11px] text-rose-300">Tests Failed</p>
                <p className="text-xl font-bold text-rose-400">{totalFailed}</p>
              </div>
              <div className="rounded-lg border border-[var(--rl-border)] bg-[var(--rl-bg-panel)] p-3">
                <p className="text-[11px] text-slate-400">Avg Latency</p>
                <p className="text-xl font-bold text-sky-400">{avgMs} ms</p>
              </div>
            </div>

            <div className="space-y-2">
              {results.map((r, idx) => (
                <div key={idx} className="rounded-lg border border-[var(--rl-border)] bg-[var(--rl-bg-panel)] p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-400">#{r.iteration}</span>
                      <span className={`font-mono font-bold ${methodBadgeColor(r.method)}`}>{r.method}</span>
                      <span className="font-semibold text-white">{r.name}</span>
                      <span className="font-mono text-[11px] text-slate-500 truncate max-w-md">{r.url}</span>
                    </div>
                    <div className="flex items-center gap-2 font-mono">
                      <span className={`rounded px-2 py-0.5 text-[11px] font-bold ${
                        r.error || r.status >= 400 ? 'bg-rose-500/20 text-rose-300' : 'bg-emerald-500/20 text-emerald-300'
                      }`}>
                        {r.status || 'ERR'}
                      </span>
                      <span className="text-slate-400">{r.durationMs}ms</span>
                    </div>
                  </div>
                  {r.error && <p className="mt-1.5 font-mono text-xs text-rose-400">{r.error}</p>}
                  {r.tests.length > 0 && (
                    <div className="mt-2 space-y-1 pl-2 border-l border-[var(--rl-border)]">
                      {r.tests.map((t, ti) => (
                        <div key={ti} className="flex items-center gap-2 text-xs">
                          {t.passed ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> : <XCircle className="w-3.5 h-3.5 text-rose-400" />}
                          <span className={t.passed ? 'text-slate-200' : 'text-rose-300'}>{t.name}</span>
                          {t.error && <span className="font-mono text-[11px] text-rose-400">— {t.error}</span>}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// 3. LIVE HOSTED MOCK SERVERS
// ---------------------------------------------------------------------------
export const MockServersView: React.FC<{
  mocks: MockServerDoc[];
  onSaveMock: (mock: MockServerDoc) => Promise<void>;
  onCreateMock: () => Promise<void>;
  onDeleteMock: (id: string) => Promise<void>;
  onTestRoute: (method: string, url: string) => void;
}> = ({ mocks, onSaveMock, onCreateMock, onDeleteMock, onTestRoute }) => {
  const [selectedId, setSelectedId] = useState(mocks[0]?.id || '');
  const [draft, setDraft] = useState<MockServerDoc | null>(null);
  const [copied, setCopied] = useState(false);

  const selected = mocks.find((m) => m.id === selectedId) || mocks[0];
  const current = draft && draft.id === selected?.id ? draft : selected;
  const origin = typeof window !== 'undefined' ? window.location.origin : '';

  const updateRoute = (idx: number, patch: Partial<MockRoute>) => {
    if (!current) return;
    const routes = current.routes.map((r, i) => (i === idx ? { ...r, ...patch } : r));
    setDraft({ ...current, routes });
  };

  const addRoute = () => {
    if (!current) return;
    setDraft({
      ...current,
      routes: [
        ...current.routes,
        {
          id: `mr_${Math.random().toString(36).slice(2, 8)}`,
          method: 'GET',
          path: '/new-endpoint',
          status: 200,
          delayMs: 50,
          headers: [],
          body: '{\n  "ok": true\n}',
          enabled: true,
        },
      ],
    });
  };

  return (
    <div className="flex flex-1 overflow-hidden bg-[var(--rl-bg-canvas)]">
      <div className="w-64 border-r border-[var(--rl-border)] bg-[var(--rl-bg-panel)] flex flex-col">
        <div className="flex items-center justify-between border-b border-[var(--rl-border)] px-3 py-2.5">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
            <Server className="w-4 h-4 text-[var(--rl-accent)]" /> Mock Servers
          </span>
          <button
            type="button"
            onClick={onCreateMock}
            className="inline-flex items-center gap-1 rounded bg-[var(--rl-accent)] px-2 py-1 text-[11px] font-bold text-[var(--rl-accent-fg)] hover:bg-[var(--rl-accent-hover)]"
          >
            <Plus className="w-3 h-3" /> New
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {mocks.map((m) => (
            <div
              key={m.id}
              onClick={() => { setSelectedId(m.id); setDraft(null); }}
              className={`group flex items-center justify-between rounded-md p-2 text-xs cursor-pointer ${
                current?.id === m.id ? 'bg-[var(--rl-accent-soft)] text-white border border-[var(--rl-accent)]/40' : 'text-slate-300 hover:bg-slate-800/60'
              }`}
            >
              <div className="min-w-0">
                <p className="font-semibold truncate">{m.name}</p>
                <p className="font-mono text-[10px] text-slate-500 truncate">/mock/{m.slug}</p>
              </div>
              <div className="flex items-center gap-1">
                <span className={`h-2 w-2 rounded-full ${m.isActive ? 'bg-emerald-400' : 'bg-slate-600'}`} />
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); onDeleteMock(m.id); }}
                  className="hidden group-hover:block p-1 text-slate-500 hover:text-rose-400"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-6">
        {current ? (
          <div className="max-w-4xl space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1 flex-1">
                <input
                  type="text"
                  value={current.name}
                  onChange={(e) => setDraft({ ...current, name: e.target.value })}
                  className="bg-transparent text-lg font-bold text-white focus:bg-slate-900 rounded px-1 focus:outline-none"
                />
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-mono text-slate-400">Live Base URL:</span>
                  <code className="rounded bg-slate-900 border border-[var(--rl-border)] px-2 py-0.5 font-mono text-emerald-300">
                    {origin}/mock/{current.slug}
                  </code>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(`${origin}/mock/${current.slug}`).catch(() => {});
                      setCopied(true);
                      setTimeout(() => setCopied(false), 1500);
                    }}
                    className="p-1 text-slate-400 hover:text-white"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                  <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[11px] text-slate-300">
                    {current.hitCount || 0} hits
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onSaveMock(current)}
                className="inline-flex items-center gap-1.5 rounded-md bg-[var(--rl-accent)] px-4 py-2 text-xs font-bold text-[var(--rl-accent-fg)] hover:bg-[var(--rl-accent-hover)]"
              >
                <Save className="w-3.5 h-3.5" /> Save & Publish Mock
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 rounded-xl border border-[var(--rl-border)] bg-[var(--rl-bg-panel)] p-4">
              <div>
                <label className="block text-[11px] uppercase tracking-wider text-slate-400 mb-1">
                  URL Slug {!current.id.startsWith('starter-') ? '(locked)' : ''}
                </label>
                <input
                  type="text"
                  disabled={!current.id.startsWith('starter-')}
                  value={current.slug}
                  onChange={(e) => setDraft({ ...current, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-') })}
                  className="w-full rounded border border-[var(--rl-border-strong)] bg-[var(--rl-bg-canvas)] px-2.5 py-1.5 font-mono text-xs text-slate-100 disabled:opacity-60"
                />
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer pt-4">
                <input
                  type="checkbox"
                  checked={current.isActive}
                  onChange={(e) => setDraft({ ...current, isActive: e.target.checked })}
                  className="accent-emerald-500"
                />
                Server Active (accepting live traffic)
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer pt-4">
                <input
                  type="checkbox"
                  checked={current.isPublic}
                  onChange={(e) => setDraft({ ...current, isPublic: e.target.checked })}
                  className="accent-[var(--rl-accent)]"
                />
                {current.isPublic ? <Globe className="w-3.5 h-3.5 text-emerald-400" /> : <Lock className="w-3.5 h-3.5 text-amber-400" />}
                Publicly callable without auth
              </label>
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                  Mock Routes ({current.routes.length}) — supports `:param` and `*` wildcards
                </h3>
                <button
                  type="button"
                  onClick={addRoute}
                  className="inline-flex items-center gap-1 rounded bg-slate-800 px-3 py-1 text-xs font-medium text-slate-200 hover:bg-slate-700"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Route
                </button>
              </div>

              {current.routes.map((route, idx) => (
                <div key={route.id || idx} className="rounded-xl border border-[var(--rl-border)] bg-[var(--rl-bg-panel)] p-4 space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={route.method}
                      onChange={(e) => updateRoute(idx, { method: e.target.value })}
                      className="rounded border border-[var(--rl-border-strong)] bg-[var(--rl-bg-canvas)] px-2 py-1.5 font-mono text-xs font-bold text-amber-400"
                    >
                      {['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'ANY'].map((m) => (
                        <option key={m} value={m}>{m}</option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={route.path}
                      onChange={(e) => updateRoute(idx, { path: e.target.value })}
                      placeholder="/users/:id"
                      className="flex-1 rounded border border-[var(--rl-border-strong)] bg-[var(--rl-bg-canvas)] px-2.5 py-1.5 font-mono text-xs text-slate-100"
                    />
                    <input
                      type="number"
                      value={route.status}
                      onChange={(e) => updateRoute(idx, { status: Number(e.target.value) || 200 })}
                      className="w-20 rounded border border-[var(--rl-border-strong)] bg-[var(--rl-bg-canvas)] px-2 py-1.5 font-mono text-xs text-emerald-300"
                      title="HTTP Status Code"
                    />
                    <input
                      type="number"
                      value={route.delayMs}
                      onChange={(e) => updateRoute(idx, { delayMs: Number(e.target.value) || 0 })}
                      className="w-24 rounded border border-[var(--rl-border-strong)] bg-[var(--rl-bg-canvas)] px-2 py-1.5 font-mono text-xs text-slate-300"
                      title="Simulated Delay (ms)"
                      placeholder="Delay ms"
                    />
                    <button
                      type="button"
                      onClick={() => onTestRoute(route.method === 'ANY' ? 'GET' : route.method, `${origin}/mock/${current.slug}${route.path.replace(/:([a-zA-Z0-9_]+)/g, '123')}`)}
                      className="inline-flex items-center gap-1 rounded bg-sky-600/20 border border-sky-500/40 px-2.5 py-1.5 text-xs font-medium text-sky-300 hover:bg-sky-600/30"
                    >
                      <ExternalLink className="w-3 h-3" /> Test
                    </button>
                    <button
                      type="button"
                      onClick={() => setDraft({ ...current, routes: current.routes.filter((_, i) => i !== idx) })}
                      className="p-1.5 text-slate-500 hover:text-rose-400"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <textarea
                    value={route.body}
                    onChange={(e) => updateRoute(idx, { body: e.target.value })}
                    rows={4}
                    spellCheck={false}
                    className="w-full rounded border border-[var(--rl-border)] bg-[var(--rl-bg-canvas)] p-2.5 font-mono text-xs text-emerald-200 focus:border-[var(--rl-accent)] focus:outline-none"
                  />
                </div>
              ))}
            </div>
          </div>
        ) : (
          <p className="text-sm text-slate-500">Create a Mock Server to serve live JSON endpoints.</p>
        )}
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// 4. API MONITORS (PRO UPTIME & CONTRACT CHECKS)
// ---------------------------------------------------------------------------
export const MonitorsView: React.FC<{
  monitors: MonitorDoc[];
  monitorRuns: MonitorRunDoc[];
  collections: ApiCollectionDoc[];
  environments: EnvironmentDoc[];
  onCreateMonitor: (mon: Omit<MonitorDoc, 'id' | 'ownerId' | 'workspaceId' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  onDeleteMonitor: (id: string) => Promise<void>;
  onRunMonitorNow: (monitorId: string) => Promise<void>;
  runningMonitorId: string | null;
}> = ({
  monitors,
  monitorRuns,
  collections,
  environments,
  onCreateMonitor,
  onDeleteMonitor,
  onRunMonitorNow,
  runningMonitorId,
}) => {
  const [name, setName] = useState('');
  const [collectionId, setCollectionId] = useState(collections[0]?.id || '');
  const [environmentId, setEnvironmentId] = useState(environments.find((e) => e.scope === 'environment')?.id || '');
  const [cronExpression, setCronExpression] = useState('*/15 * * * *');

  return (
    <div className="flex-1 overflow-y-auto bg-[var(--rl-bg-canvas)] p-6">
      <div className="max-w-5xl mx-auto space-y-6">
        <div>
          <h1 className="text-lg font-bold text-white flex items-center gap-2">
            <Activity className="w-5 h-5 text-[var(--rl-accent)]" /> API Monitors & Contract Health
          </h1>
          <p className="text-xs text-slate-400">
            Schedule and trigger server-side collection runs with real-time latency tracking and persistent run logs.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-5 gap-3 rounded-xl border border-[var(--rl-border)] bg-[var(--rl-bg-panel)] p-4">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Monitor name (e.g. Prod Checkout Health)"
            className="md:col-span-2 rounded border border-[var(--rl-border-strong)] bg-[var(--rl-bg-canvas)] px-3 py-2 text-xs text-slate-100"
          />
          <select
            value={collectionId}
            onChange={(e) => setCollectionId(e.target.value)}
            className="rounded border border-[var(--rl-border-strong)] bg-[var(--rl-bg-canvas)] px-2.5 py-2 text-xs text-slate-100"
          >
            {collections.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <input
            type="text"
            value={cronExpression}
            onChange={(e) => setCronExpression(e.target.value)}
            placeholder="*/15 * * * *"
            className="rounded border border-[var(--rl-border-strong)] bg-[var(--rl-bg-canvas)] px-2.5 py-2 font-mono text-xs text-slate-100"
          />
          <button
            type="button"
            onClick={async () => {
              if (!name.trim() || !collectionId) return;
              await onCreateMonitor({
                name: name.trim(),
                collectionId,
                environmentId,
                cronExpression,
                enabled: true,
                lastStatus: 'pending',
                lastLatencyMs: 0,
                lastPassRate: 100,
                lastRunAt: 0,
              });
              setName('');
            }}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[var(--rl-accent)] px-4 py-2 text-xs font-bold text-[var(--rl-accent-fg)] hover:bg-[var(--rl-accent-hover)]"
          >
            <Plus className="w-3.5 h-3.5" /> Create Monitor
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {monitors.map((m) => {
            const runs = monitorRuns.filter((r) => r.monitorId === m.id).slice(0, 5);
            const colName = collections.find((c) => c.id === m.collectionId)?.name || m.collectionId;
            return (
              <div key={m.id} className="rounded-xl border border-[var(--rl-border)] bg-[var(--rl-bg-panel)] p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`h-2.5 w-2.5 rounded-full ${
                          m.lastStatus === 'healthy'
                            ? 'bg-emerald-400'
                            : m.lastStatus === 'degraded'
                            ? 'bg-amber-400'
                            : m.lastStatus === 'failing'
                            ? 'bg-rose-400'
                            : 'bg-slate-500'
                        }`}
                      />
                      <h3 className="text-sm font-bold text-white">{m.name}</h3>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Collection: <span className="text-slate-200">{colName}</span> · Cron: <code className="text-[var(--rl-secondary)]">{m.cronExpression}</code>
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={runningMonitorId === m.id}
                      onClick={() => onRunMonitorNow(m.id)}
                      className="inline-flex items-center gap-1 rounded bg-emerald-600/20 border border-emerald-500/40 px-2.5 py-1 text-xs font-semibold text-emerald-300 hover:bg-emerald-600/30 disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3 h-3 ${runningMonitorId === m.id ? 'animate-spin' : ''}`} />
                      {runningMonitorId === m.id ? 'Running...' : 'Run Now'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteMonitor(m.id)}
                      className="p-1 text-slate-500 hover:text-rose-400"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded bg-[var(--rl-bg-canvas)] p-2 border border-[var(--rl-border)]/80">
                    <p className="text-[10px] text-slate-500 uppercase">Status</p>
                    <p className="text-xs font-bold capitalize text-slate-200">{m.lastStatus}</p>
                  </div>
                  <div className="rounded bg-[var(--rl-bg-canvas)] p-2 border border-[var(--rl-border)]/80">
                    <p className="text-[10px] text-slate-500 uppercase">Pass Rate</p>
                    <p className="text-xs font-bold text-emerald-400">{m.lastPassRate}%</p>
                  </div>
                  <div className="rounded bg-[var(--rl-bg-canvas)] p-2 border border-[var(--rl-border)]/80">
                    <p className="text-[10px] text-slate-500 uppercase">Avg Latency</p>
                    <p className="text-xs font-bold text-sky-400">{m.lastLatencyMs} ms</p>
                  </div>
                </div>

                {runs.length > 0 && (
                  <div className="space-y-1">
                    <p className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">Recent Server Runs</p>
                    {runs.map((run) => (
                      <div key={run.id} className="flex items-center justify-between rounded bg-[var(--rl-bg-canvas)] px-2.5 py-1.5 text-[11px] font-mono">
                        <span className={run.status === 'passed' ? 'text-emerald-400' : 'text-rose-400'}>
                          {run.status === 'passed' ? '✔ PASS' : '✖ FAIL'} ({run.passedTests}/{run.passedTests + run.failedTests} tests)
                        </span>
                        <span className="text-slate-400">{run.avgLatencyMs}ms · {new Date(run.executedAt).toLocaleTimeString()}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// 5. SEMANTIC VERSIONING & VISUAL DIFFS
// ---------------------------------------------------------------------------
export const VersioningView: React.FC<{
  collections: ApiCollectionDoc[];
  versions: CollectionVersionDoc[];
  onCreateSnapshot: (col: ApiCollectionDoc, releaseType: 'patch' | 'minor' | 'major', branch: string, changelog: string) => Promise<void>;
  onRollbackVersion: (col: ApiCollectionDoc, ver: CollectionVersionDoc) => Promise<void>;
}> = ({ collections, versions, onCreateSnapshot, onRollbackVersion }) => {
  const [colId, setColId] = useState(collections[0]?.id || '');
  const [releaseType, setReleaseType] = useState<'patch' | 'minor' | 'major'>('minor');
  const [branch, setBranch] = useState('main');
  const [changelog, setChangelog] = useState('');
  const [baseVerId, setBaseVerId] = useState<string>('');
  const [compareVerId, setCompareVerId] = useState<string>('current');

  const selectedCol = collections.find((c) => c.id === colId) || collections[0];
  const colVersions = useMemo(
    () => versions.filter((v) => v.collectionId === selectedCol?.id).sort((a, b) => b.createdAt - a.createdAt),
    [versions, selectedCol]
  );

  const nextVersion = selectedCol ? bumpSemver(selectedCol.version, releaseType) : '1.0.1';

  const diffResult = useMemo(() => {
    if (!selectedCol) return null;
    const baseVer = colVersions.find((v) => v.id === baseVerId) || colVersions[0];
    if (!baseVer) return null;
    const targetItems =
      compareVerId === 'current'
        ? selectedCol.items
        : colVersions.find((v) => v.id === compareVerId)?.snapshot || selectedCol.items;
    return diffCollectionSnapshots(baseVer.snapshot, targetItems);
  }, [selectedCol, colVersions, baseVerId, compareVerId]);

  return (
    <div className="flex-1 overflow-y-auto bg-[var(--rl-bg-canvas)] p-6">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-bold text-white flex items-center gap-2">
              <GitBranch className="w-5 h-5 text-[var(--rl-accent)]" /> Semantic Versioning, Releases & Visual Diff
            </h1>
            <p className="text-xs text-slate-400">
              Tag immutable semantic versions (`v1.0.0`, `v1.1.0`, `v2.0.0`), track branches & changelogs, diff endpoints, and roll back instantly.
            </p>
          </div>
          <select
            value={selectedCol?.id || ''}
            onChange={(e) => { setColId(e.target.value); setBaseVerId(''); }}
            className="rounded-md border border-[var(--rl-border-strong)] bg-[var(--rl-bg-panel)] px-3 py-1.5 text-xs text-slate-100"
          >
            {collections.map((c) => (
              <option key={c.id} value={c.id}>{c.name} (Current: v{c.version})</option>
            ))}
          </select>
        </div>

        {/* Publish New Version Card */}
        {selectedCol && (
          <div className="rounded-xl border border-[var(--rl-border)] bg-[var(--rl-bg-panel)] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                Create Semantic Version Snapshot
              </h2>
              <span className="rounded bg-[var(--rl-accent-soft)] px-2 py-0.5 font-mono text-xs font-bold text-[var(--rl-accent)]">
                v{selectedCol.version} → v{nextVersion}
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <select
                value={releaseType}
                onChange={(e) => setReleaseType(e.target.value as 'patch' | 'minor' | 'major')}
                className="rounded border border-[var(--rl-border-strong)] bg-[var(--rl-bg-canvas)] px-2.5 py-2 text-xs text-slate-100"
              >
                <option value="patch">Patch (bug fix)</option>
                <option value="minor">Minor (new endpoints)</option>
                <option value="major">Major (breaking change)</option>
              </select>
              <input
                type="text"
                value={branch}
                onChange={(e) => setBranch(e.target.value)}
                placeholder="Branch (e.g. main, feat/v2)"
                className="rounded border border-[var(--rl-border-strong)] bg-[var(--rl-bg-canvas)] px-2.5 py-2 font-mono text-xs text-slate-100"
              />
              <input
                type="text"
                value={changelog}
                onChange={(e) => setChangelog(e.target.value)}
                placeholder="Release notes / changelog..."
                className="md:col-span-2 rounded border border-[var(--rl-border-strong)] bg-[var(--rl-bg-canvas)] px-2.5 py-2 text-xs text-slate-100"
              />
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={async () => {
                  await onCreateSnapshot(
                    selectedCol,
                    releaseType,
                    branch.trim() || 'main',
                    changelog.trim() || `Release v${nextVersion}`
                  );
                  setChangelog('');
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--rl-accent)] px-4 py-2 text-xs font-bold text-[var(--rl-accent-fg)] hover:bg-[var(--rl-accent-hover)]"
              >
                <Sparkles className="w-3.5 h-3.5" /> Publish v{nextVersion}
              </button>
            </div>
          </div>
        )}

        {/* Diff Explorer */}
        {colVersions.length > 0 && diffResult && (
          <div className="rounded-xl border border-[var(--rl-border)] bg-[var(--rl-bg-panel)] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                <GitCompare className="w-4 h-4 text-sky-400" /> Semantic Endpoint Diff
              </h3>
              <div className="flex items-center gap-2 text-xs">
                <select
                  value={baseVerId || colVersions[0]?.id || ''}
                  onChange={(e) => setBaseVerId(e.target.value)}
                  className="rounded border border-[var(--rl-border-strong)] bg-[var(--rl-bg-canvas)] px-2 py-1 font-mono text-xs text-slate-200"
                >
                  {colVersions.map((v) => (
                    <option key={v.id} value={v.id}>{v.versionTag} ({v.branch})</option>
                  ))}
                </select>
                <span className="text-slate-500">→</span>
                <select
                  value={compareVerId}
                  onChange={(e) => setCompareVerId(e.target.value)}
                  className="rounded border border-[var(--rl-border-strong)] bg-[var(--rl-bg-canvas)] px-2 py-1 font-mono text-xs text-slate-200"
                >
                  <option value="current">Current Working Draft</option>
                  {colVersions.map((v) => (
                    <option key={v.id} value={v.id}>{v.versionTag} ({v.branch})</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex items-center gap-3 text-xs font-mono">
              <span className="rounded bg-emerald-500/15 px-2 py-0.5 text-emerald-300">+{diffResult.summary.added} added</span>
              <span className="rounded bg-amber-500/15 px-2 py-0.5 text-[var(--rl-secondary)]">~{diffResult.summary.modified} modified</span>
              <span className="rounded bg-rose-500/15 px-2 py-0.5 text-rose-300">-{diffResult.summary.removed} removed</span>
              <span className="rounded bg-slate-800 px-2 py-0.5 text-slate-400">{diffResult.summary.unchanged} unchanged</span>
            </div>

            <div className="space-y-1.5 text-xs font-mono">
              {diffResult.added.map((r: ApiRequestItem, i: number) => (
                <div key={`a-${i}`} className="rounded border border-emerald-500/30 bg-emerald-950/20 px-3 py-1.5 text-emerald-300">
                  + [{r.method}] {r.name} — {r.url}
                </div>
              ))}
              {diffResult.modified.map((m: { after: ApiRequestItem; changes: string[] }, i: number) => (
                <div key={`m-${i}`} className="rounded border border-amber-500/30 bg-amber-950/20 px-3 py-1.5 text-amber-200">
                  ~ [{m.after.method}] {m.after.name}: {m.changes.join(' · ')}
                </div>
              ))}
              {diffResult.removed.map((r: ApiRequestItem, i: number) => (
                <div key={`r-${i}`} className="rounded border border-rose-500/30 bg-rose-950/20 px-3 py-1.5 text-rose-300">
                  - [{r.method}] {r.name} — {r.url}
                </div>
              ))}
              {diffResult.summary.added === 0 && diffResult.summary.modified === 0 && diffResult.summary.removed === 0 && (
                <p className="text-slate-500 font-sans">No endpoint differences between selected versions.</p>
              )}
            </div>
          </div>
        )}

        {/* Version History Timeline */}
        <div className="space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Version History ({colVersions.length})</h3>
          {colVersions.map((ver) => (
            <div key={ver.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--rl-border)] bg-[var(--rl-bg-panel)] p-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className="rounded bg-[var(--rl-accent-soft)] px-2 py-0.5 font-mono text-xs font-bold text-[var(--rl-accent)]">
                    {ver.versionTag}
                  </span>
                  <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[11px] text-sky-300">
                    {ver.branch}
                  </span>
                  <span className="text-xs text-slate-400">{ver.itemCount} endpoints</span>
                </div>
                <p className="mt-1 text-xs text-slate-200">{ver.changelog}</p>
                <p className="mt-0.5 text-[10px] text-slate-500">{new Date(ver.createdAt).toLocaleString()}</p>
              </div>
              {selectedCol && (
                <button
                  type="button"
                  onClick={() => onRollbackVersion(selectedCol, ver)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[var(--rl-border-strong)] bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-amber-500/50 hover:text-[var(--rl-secondary)]"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Restore Snapshot
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// 6. CI/CD PIPELINE & CLI BUILDER
// ---------------------------------------------------------------------------
export const PipelinesView: React.FC<{
  collections: ApiCollectionDoc[];
  environments: EnvironmentDoc[];
}> = ({ collections, environments }) => {
  const [provider, setProvider] = useState<'github-actions' | 'gitlab-ci' | 'jenkins' | 'cli'>('github-actions');
  const [colId, setColId] = useState(collections[0]?.id || '');
  const [envId, setEnvId] = useState(environments.find((e) => e.scope === 'environment')?.id || '');
  const [iterations, setIterations] = useState(1);
  const [bail, setBail] = useState(true);
  const [cron, setCron] = useState('0 */6 * * *');
  const [copied, setCopied] = useState(false);

  const selectedCol = collections.find((c) => c.id === colId) || collections[0];
  const selectedEnv = environments.find((e) => e.id === envId);

  const slug = (selectedCol?.name || 'api').toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const envSlug = selectedEnv ? selectedEnv.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') : '';

  const generated = useMemo(
    () =>
      generatePipelineConfig({
        provider,
        collectionFile: `collections/${slug}.postman_collection.json`,
        envFile: envSlug ? `environments/${envSlug}.json` : '',
        iterations,
        bail,
        scheduleCron: cron,
      }),
    [provider, slug, envSlug, iterations, bail, cron]
  );

  const fileNames: Record<string, string> = {
    'github-actions': '.github/workflows/api-tests.yml',
    'gitlab-ci': '.gitlab-ci.yml',
    jenkins: 'Jenkinsfile',
    cli: 'run-api-tests.sh',
  };

  return (
    <div className="flex-1 overflow-y-auto bg-[var(--rl-bg-canvas)] p-6">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-bold text-white flex items-center gap-2">
              <Workflow className="w-5 h-5 text-[var(--rl-accent)]" /> CI/CD Pipeline & Open-Source CLI Generator
            </h1>
            <p className="text-xs text-slate-400">
              Generate drop-in GitHub Actions, GitLab CI, Jenkinsfile, and headless <code className="text-emerald-300">reqlab</code> CLI commands with JUnit XML reports.
            </p>
          </div>
          {selectedCol && (
            <button
              type="button"
              onClick={() => downloadFile(`${slug}.postman_collection.json`, JSON.stringify(exportPostmanV21(selectedCol), null, 2))}
              className="inline-flex items-center gap-1.5 rounded-md border border-[var(--rl-border-strong)] bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
            >
              <Download className="w-3.5 h-3.5" /> Export Collection JSON
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 rounded-xl border border-[var(--rl-border)] bg-[var(--rl-bg-panel)] p-4">
          <div>
            <label className="block text-[11px] uppercase tracking-wider text-slate-400 mb-1">Collection</label>
            <select
              value={selectedCol?.id || ''}
              onChange={(e) => setColId(e.target.value)}
              className="w-full rounded border border-[var(--rl-border-strong)] bg-[var(--rl-bg-canvas)] px-2.5 py-2 text-xs text-slate-100"
            >
              {collections.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-[11px] uppercase tracking-wider text-slate-400 mb-1">Environment</label>
            <select
              value={envId}
              onChange={(e) => setEnvId(e.target.value)}
              className="w-full rounded border border-[var(--rl-border-strong)] bg-[var(--rl-bg-canvas)] px-2.5 py-2 text-xs text-slate-100"
            >
              <option value="">None</option>
              {environments.filter((e) => e.scope === 'environment').map((e) => (
                <option key={e.id} value={e.id}>{e.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] uppercase tracking-wider text-slate-400 mb-1">Schedule Cron</label>
            <input
              type="text"
              value={cron}
              onChange={(e) => setCron(e.target.value)}
              className="w-full rounded border border-[var(--rl-border-strong)] bg-[var(--rl-bg-canvas)] px-2.5 py-2 font-mono text-xs text-slate-100"
            />
          </div>
          <div className="flex flex-col justify-between">
            <div className="flex items-center gap-2">
              <label className="text-[11px] text-slate-400">Runs:</label>
              <input
                type="number"
                min={1}
                max={20}
                value={iterations}
                onChange={(e) => setIterations(Math.max(1, Number(e.target.value) || 1))}
                className="w-16 rounded border border-[var(--rl-border-strong)] bg-[var(--rl-bg-canvas)] px-2 py-1 text-xs text-slate-100"
              />
            </div>
            <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input type="checkbox" checked={bail} onChange={(e) => setBail(e.target.checked)} className="accent-[var(--rl-accent)]" />
              Fail fast (--bail)
            </label>
          </div>
        </div>

        <div className="rounded-xl border border-[var(--rl-border)] bg-[var(--rl-bg-panel)] overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--rl-border)] px-4 py-2.5">
            <div className="flex gap-1.5">
              {[
                { id: 'github-actions', label: 'GitHub Actions' },
                { id: 'gitlab-ci', label: 'GitLab CI' },
                { id: 'jenkins', label: 'Jenkinsfile' },
                { id: 'cli', label: 'ReqLab CLI' },
              ].map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setProvider(p.id as typeof provider)}
                  className={`rounded px-3 py-1 text-xs font-semibold transition ${
                    provider === p.id ? 'bg-[var(--rl-accent)] text-[var(--rl-accent-fg)] font-bold' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(generated).catch(() => {});
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                }}
                className="inline-flex items-center gap-1 rounded bg-slate-800 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-700"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
              <button
                type="button"
                onClick={() => downloadFile(fileNames[provider].split('/').pop() || 'pipeline.yml', generated, 'text/yaml')}
                className="inline-flex items-center gap-1 rounded bg-slate-800 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-700"
              >
                <Download className="w-3.5 h-3.5" /> Download {fileNames[provider]}
              </button>
            </div>
          </div>
          <pre className="p-4 font-mono text-xs text-emerald-200 overflow-x-auto whitespace-pre leading-relaxed bg-[var(--rl-bg-deep)]">
            {generated}
          </pre>
        </div>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// 7. INTERACTIVE API DOCUMENTATION GENERATOR
// ---------------------------------------------------------------------------
export const ApiDocsView: React.FC<{
  collections: ApiCollectionDoc[];
  mergedVars: Record<string, string>;
  onTogglePublic: (col: ApiCollectionDoc) => Promise<void>;
}> = ({ collections, mergedVars, onTogglePublic }) => {
  const [colId, setColId] = useState(collections[0]?.id || '');
  const [snippetLang, setSnippetLang] = useState('curl');

  const selectedCol = collections.find((c) => c.id === colId) || collections[0];
  const flat = useMemo(
    () => (selectedCol ? (flattenCollectionItems(selectedCol.items) as Array<ApiRequestItem & { folderPath?: string }>) : []),
    [selectedCol]
  );

  if (!selectedCol) {
    return <div className="p-8 text-sm text-slate-500">Create a collection to generate API Documentation.</div>;
  }

  return (
    <div className="flex-1 overflow-y-auto bg-[var(--rl-bg-canvas)] p-6">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--rl-border)] pb-4">
          <div>
            <div className="flex items-center gap-2">
              <BookOpen className="w-5 h-5 text-[var(--rl-accent)]" />
              <h1 className="text-xl font-bold text-white">{selectedCol.name}</h1>
              <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-xs text-[var(--rl-secondary)]">
                v{selectedCol.version}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-400">{selectedCol.description || 'Interactive API Reference'}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedCol.id}
              onChange={(e) => setColId(e.target.value)}
              className="rounded border border-[var(--rl-border-strong)] bg-[var(--rl-bg-panel)] px-2.5 py-1.5 text-xs text-slate-100"
            >
              {collections.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <select
              value={snippetLang}
              onChange={(e) => setSnippetLang(e.target.value)}
              className="rounded border border-[var(--rl-border-strong)] bg-[var(--rl-bg-panel)] px-2.5 py-1.5 text-xs text-slate-100"
            >
              <option value="curl">cURL</option>
              <option value="javascript-fetch">JS Fetch</option>
              <option value="python-requests">Python</option>
              <option value="go-http">Go</option>
            </select>
            <button
              type="button"
              onClick={() => onTogglePublic(selectedCol)}
              className={`inline-flex items-center gap-1 rounded border px-2.5 py-1.5 text-xs font-semibold ${
                selectedCol.isPublic
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                  : 'border-[var(--rl-border-strong)] bg-slate-800 text-slate-300'
              }`}
            >
              {selectedCol.isPublic ? <Globe className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
              {selectedCol.isPublic ? 'Public Docs' : 'Private'}
            </button>
            <button
              type="button"
              onClick={() => downloadFile(`${selectedCol.name.toLowerCase().replace(/\s+/g, '-')}-docs.md`, generateMarkdownDocs(selectedCol, mergedVars), 'text/markdown')}
              className="inline-flex items-center gap-1 rounded bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
            >
              <Download className="w-3.5 h-3.5" /> Markdown
            </button>
            <button
              type="button"
              onClick={() => downloadFile(`${selectedCol.name.toLowerCase().replace(/\s+/g, '-')}-openapi.json`, JSON.stringify(exportOpenApi(selectedCol), null, 2))}
              className="inline-flex items-center gap-1 rounded bg-[var(--rl-accent)] px-3 py-1.5 text-xs font-bold text-[var(--rl-accent-fg)] hover:bg-[var(--rl-accent-hover)]"
            >
              <Download className="w-3.5 h-3.5" /> OpenAPI 3.0
            </button>
          </div>
        </div>

        <div className="space-y-5">
          {flat.map((r) => (
            <div key={r.id} className="grid grid-cols-1 lg:grid-cols-2 gap-4 rounded-xl border border-[var(--rl-border)] bg-[var(--rl-bg-panel)] p-5">
              <div className="space-y-2.5">
                {r.folderPath && <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">{r.folderPath}</span>}
                <h2 className="text-base font-bold text-white">{r.name}</h2>
                <div className="flex items-center gap-2 rounded bg-[var(--rl-bg-canvas)] border border-[var(--rl-border)] px-3 py-1.5 font-mono text-xs">
                  <span className={`font-bold ${methodBadgeColor(r.method, r.protocol)}`}>{r.method}</span>
                  <span className="text-slate-300 break-all">{r.url}</span>
                </div>
                {r.description && <p className="text-xs text-slate-400 leading-relaxed">{r.description}</p>}
                {r.params?.length > 0 && (
                  <div className="pt-1">
                    <p className="text-[11px] font-semibold text-slate-400 mb-1">Query Parameters</p>
                    <div className="space-y-1 font-mono text-xs">
                      {r.params.map((p) => (
                        <div key={p.id} className="flex items-center justify-between rounded bg-[var(--rl-bg-canvas)] px-2.5 py-1">
                          <span className="text-sky-300">{p.key}</span>
                          <span className="text-slate-400">{p.value}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
              <div className="flex flex-col">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                  Example Request ({snippetLang})
                </span>
                <pre className="flex-1 rounded-lg border border-[var(--rl-border)] bg-[var(--rl-bg-deep)] p-3 font-mono text-[11px] text-emerald-200 overflow-x-auto whitespace-pre-wrap">
                  {generateCodeSnippet(r, snippetLang, mergedVars, selectedCol.auth)}
                </pre>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
