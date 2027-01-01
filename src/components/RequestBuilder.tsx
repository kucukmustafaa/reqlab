import React, { useMemo, useRef, useState } from 'react';
import {
  Send,
  Save,
  Plus,
  X,
  Copy,
  Check,
  Sparkles,
  CheckCircle2,
  XCircle,
  Clock,
  HardDrive,
  Radio,
  Plug,
  Unplug,
  Code2,
  Terminal,
  Download,
  Search,
} from 'lucide-react';
import type { ApiRequestItem, OpenTab, RequestAuth, RequestProtocol } from '../types';
import { KeyValueEditor } from './KeyValueEditor';
import { methodBadgeColor, methodShortLabel } from './Sidebar';
import { interpolate } from '../../shared/engine.mjs';
import { generateCodeSnippet } from '../../shared/codegen.mjs';

interface RequestBuilderProps {
  tabs: OpenTab[];
  activeTabId: string;
  mergedVars: Record<string, string>;
  onSelectTab: (tabId: string) => void;
  onCloseTab: (tabId: string) => void;
  onNewTab: (protocol?: RequestProtocol) => void;
  onUpdateRequest: (tabId: string, updater: (req: ApiRequestItem) => ApiRequestItem) => void;
  onSend: (tabId: string) => void;
  onSave: (tabId: string) => void;
}

const HTTP_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'];

const CODE_LANGS = [
  { id: 'curl', label: 'cURL' },
  { id: 'javascript-fetch', label: 'JS Fetch' },
  { id: 'nodejs-axios', label: 'Node Axios' },
  { id: 'python-requests', label: 'Python' },
  { id: 'go-http', label: 'Go' },
  { id: 'rust-reqwest', label: 'Rust' },
  { id: 'php-curl', label: 'PHP' },
  { id: 'java-httpclient', label: 'Java' },
];

const TEST_SNIPPETS = [
  {
    label: 'Status 200',
    code: `pm.test("Status code is 200", () => {\n  pm.response.to.have.status(200);\n});`,
  },
  {
    label: 'Response Time < 500ms',
    code: `pm.test("Response time is fast", () => {\n  pm.expect(pm.response.responseTime).to.be.below(500);\n});`,
  },
  {
    label: 'JSON Property',
    code: `pm.test("Has expected JSON field", () => {\n  const data = pm.response.json();\n  pm.expect(data).to.have.property("id");\n});`,
  },
  {
    label: 'Save Env Var',
    code: `const json = pm.response.json();\nif (json?.token) pm.environment.set("apiToken", json.token);`,
  },
];

const PRE_SNIPPETS = [
  {
    label: 'Set Timestamp',
    code: `pm.environment.set("reqTimestamp", new Date().toISOString());`,
  },
  {
    label: 'Log Variables',
    code: `console.log("Target baseUrl:", pm.variables.get("baseUrl"));`,
  },
];

function formatBytes(bytes: number): string {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const RequestBuilder: React.FC<RequestBuilderProps> = ({
  tabs,
  activeTabId,
  mergedVars,
  onSelectTab,
  onCloseTab,
  onNewTab,
  onUpdateRequest,
  onSend,
  onSave,
}) => {
  const activeTab = tabs.find((t) => t.tabId === activeTabId) || tabs[0];
  const [reqTab, setReqTab] = useState<'params' | 'auth' | 'headers' | 'body' | 'pre' | 'tests' | 'code'>('params');
  const [resTab, setResTab] = useState<'pretty' | 'raw' | 'preview' | 'headers' | 'cookies' | 'tests' | 'console'>('pretty');
  const [codeLang, setCodeLang] = useState('curl');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [responseSearch, setResponseSearch] = useState('');

  // WebSocket & SSE live state
  const wsRef = useRef<WebSocket | null>(null);
  const sseRef = useRef<EventSource | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [wsMessage, setWsMessage] = useState('{"type":"ping","text":"Hello from ReqLab"}');
  const [wsLog, setWsLog] = useState<Array<{ id: string; dir: 'in' | 'out' | 'sys'; data: string; ts: string }>>([]);
  const [sseConnected, setSseConnected] = useState(false);
  const [sseEvents, setSseEvents] = useState<Array<{ id: string; event: string; data: string; ts: string }>>([]);

  const copyText = (text: string, key: string) => {
    navigator.clipboard.writeText(text).catch(() => {});
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1500);
  };

  const req = activeTab?.request;
  const resp = activeTab?.response;

  const resolvedUrlPreview = useMemo(() => {
    if (!req) return '';
    return interpolate(req.url || '', mergedVars);
  }, [req, mergedVars]);

  const codeSnippet = useMemo(() => {
    if (!req) return '';
    return generateCodeSnippet(req, codeLang, mergedVars);
  }, [req, codeLang, mergedVars]);

  const prettyBody = useMemo(() => {
    if (!resp?.body) return '';
    if (resp.isBinary) return `[Binary response: ${resp.contentType || 'application/octet-stream'}, ${formatBytes(resp.sizeBytes)}]`;
    try {
      return JSON.stringify(JSON.parse(resp.body), null, 2);
    } catch {
      return resp.body;
    }
  }, [resp]);

  const filteredPrettyBody = useMemo(() => {
    if (!responseSearch.trim()) return prettyBody;
    const q = responseSearch.toLowerCase();
    return prettyBody
      .split('\n')
      .filter((line) => line.toLowerCase().includes(q))
      .join('\n');
  }, [prettyBody, responseSearch]);

  if (!activeTab || !req) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center bg-[var(--rl-bg-canvas)] text-slate-400 gap-4">
        <p className="text-sm">No open request tabs.</p>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => onNewTab('http')}
            className="rounded-md bg-[var(--rl-accent)] px-4 py-2 text-xs font-bold text-[var(--rl-accent-fg)] hover:bg-[var(--rl-accent-hover)]"
          >
            + New HTTP Request
          </button>
          <button
            type="button"
            onClick={() => onNewTab('graphql')}
            className="rounded-md bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700"
          >
            + GraphQL
          </button>
          <button
            type="button"
            onClick={() => onNewTab('ws')}
            className="rounded-md bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700"
          >
            + WebSocket
          </button>
        </div>
      </div>
    );
  }

  const update = (patch: Partial<ApiRequestItem>) => {
    onUpdateRequest(activeTab.tabId, (prev) => ({ ...prev, ...patch }));
  };

  const updateAuth = (patch: Partial<RequestAuth>) => {
    onUpdateRequest(activeTab.tabId, (prev) => ({
      ...prev,
      auth: { ...(prev.auth || { type: 'none' }), ...patch },
    }));
  };

  const prettifyJsonBody = () => {
    try {
      const formatted = JSON.stringify(JSON.parse(req.bodyRaw), null, 2);
      update({ bodyRaw: formatted });
    } catch {
      // leave raw as-is
    }
  };

  // WebSocket handlers
  const handleWsConnect = () => {
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
      setWsConnected(false);
      return;
    }
    const target = interpolate(req.url, mergedVars);
    try {
      const ws = new WebSocket(target);
      wsRef.current = ws;
      ws.onopen = () => {
        setWsConnected(true);
        setWsLog((l) => [{ id: crypto.randomUUID(), dir: 'sys', data: `Connected to ${target}`, ts: new Date().toLocaleTimeString() }, ...l]);
      };
      ws.onmessage = (ev) => {
        setWsLog((l) => [{ id: crypto.randomUUID(), dir: 'in', data: String(ev.data), ts: new Date().toLocaleTimeString() }, ...l]);
      };
      ws.onerror = () => {
        setWsLog((l) => [{ id: crypto.randomUUID(), dir: 'sys', data: 'WebSocket connection error', ts: new Date().toLocaleTimeString() }, ...l]);
      };
      ws.onclose = (ev) => {
        setWsConnected(false);
        wsRef.current = null;
        setWsLog((l) => [{ id: crypto.randomUUID(), dir: 'sys', data: `Disconnected (code ${ev.code})`, ts: new Date().toLocaleTimeString() }, ...l]);
      };
    } catch (err) {
      setWsLog((l) => [{ id: crypto.randomUUID(), dir: 'sys', data: String(err), ts: new Date().toLocaleTimeString() }, ...l]);
    }
  };

  const handleWsSend = () => {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    const payload = interpolate(wsMessage, mergedVars);
    wsRef.current.send(payload);
    setWsLog((l) => [{ id: crypto.randomUUID(), dir: 'out', data: payload, ts: new Date().toLocaleTimeString() }, ...l]);
  };

  // SSE handlers
  const handleSseToggle = () => {
    if (sseRef.current) {
      sseRef.current.close();
      sseRef.current = null;
      setSseConnected(false);
      return;
    }
    const target = interpolate(req.url, mergedVars);
    const proxyUrl = `/api/sse-proxy?url=${encodeURIComponent(target)}`;
    const es = new EventSource(proxyUrl);
    sseRef.current = es;
    setSseConnected(true);
    setSseEvents([]);

    const pushEv = (event: string, data: string) => {
      setSseEvents((prev) => [{ id: crypto.randomUUID(), event, data, ts: new Date().toLocaleTimeString() }, ...prev]);
    };

    es.onmessage = (e) => pushEv('message', e.data);
    es.addEventListener('metric', (e) => pushEv('metric', (e as MessageEvent).data));
    es.addEventListener('complete', (e) => {
      pushEv('complete', (e as MessageEvent).data);
      es.close();
      sseRef.current = null;
      setSseConnected(false);
    });
    es.onerror = () => {
      es.close();
      sseRef.current = null;
      setSseConnected(false);
    };
  };

  const passedCount = resp?.testResults?.filter((t) => t.passed).length ?? 0;
  const failedCount = resp?.testResults?.filter((t) => !t.passed).length ?? 0;

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-[var(--rl-bg-canvas)]">
      {/* Open Request Tabs Strip */}
      <div className="flex items-center border-b border-[var(--rl-border)] bg-[var(--rl-bg-panel)] overflow-x-auto">
        {tabs.map((t) => {
          const isCurrent = t.tabId === activeTab.tabId;
          return (
            <div
              key={t.tabId}
              onClick={() => onSelectTab(t.tabId)}
              className={`group flex items-center gap-2 border-r border-[var(--rl-border)]/90 px-3 py-2 text-xs cursor-pointer shrink-0 max-w-[210px] transition ${
                isCurrent
                  ? 'bg-[var(--rl-bg-canvas)] text-white border-t-2 border-t-[var(--rl-accent)]'
                  : 'text-slate-400 hover:bg-slate-800/40 hover:text-slate-200 border-t-2 border-t-transparent'
              }`}
            >
              <span className={`font-mono text-[10px] font-bold ${methodBadgeColor(t.request.method, t.request.protocol)}`}>
                {methodShortLabel(t.request.method, t.request.protocol)}
              </span>
              <span className="truncate">{t.request.name || 'Untitled'}</span>
              {t.isDirty && <span className="h-1.5 w-1.5 rounded-full bg-[var(--rl-accent)] shrink-0" title="Unsaved changes" />}
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); onCloseTab(t.tabId); }}
                className="ml-auto rounded p-0.5 text-slate-500 opacity-60 hover:bg-slate-700 hover:text-white hover:opacity-100"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          );
        })}

        <div className="flex items-center gap-1 px-2">
          <button
            type="button"
            onClick={() => onNewTab('http')}
            className="rounded p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
            title="New HTTP Tab"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onNewTab('graphql')}
            className="rounded px-1.5 py-1 font-mono text-[10px] text-pink-400 hover:bg-slate-800"
            title="New GraphQL Tab"
          >
            +GQL
          </button>
          <button
            type="button"
            onClick={() => onNewTab('ws')}
            className="rounded px-1.5 py-1 font-mono text-[10px] text-cyan-400 hover:bg-slate-800"
            title="New WebSocket Tab"
          >
            +WS
          </button>
          <button
            type="button"
            onClick={() => onNewTab('sse')}
            className="rounded px-1.5 py-1 font-mono text-[10px] text-teal-400 hover:bg-slate-800"
            title="New SSE Stream Tab"
          >
            +SSE
          </button>
        </div>
      </div>

      {/* Request Title & Protocol Bar */}
      <div className="flex items-center justify-between gap-3 border-b border-[var(--rl-border)]/80 px-4 py-2 bg-[var(--rl-bg-sub)]">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <input
            type="text"
            value={req.name}
            onChange={(e) => update({ name: e.target.value })}
            className="bg-transparent text-sm font-semibold text-white focus:bg-slate-900 rounded px-1.5 py-0.5 focus:outline-none min-w-[180px]"
          />
          <select
            value={req.protocol}
            onChange={(e) => {
              const p = e.target.value as RequestProtocol;
              update({
                protocol: p,
                method: p === 'graphql' ? 'POST' : p === 'ws' || p === 'sse' ? 'GET' : req.method,
                bodyMode: p === 'graphql' ? 'graphql' : req.bodyMode,
              });
            }}
            className="rounded border border-[var(--rl-border-strong)] bg-slate-900 px-2 py-0.5 text-[11px] font-medium text-slate-300 focus:border-[var(--rl-accent)] focus:outline-none"
          >
            <option value="http">HTTP / REST</option>
            <option value="graphql">GraphQL</option>
            <option value="ws">WebSocket</option>
            <option value="sse">SSE Stream</option>
          </select>
        </div>

        <button
          type="button"
          onClick={() => onSave(activeTab.tabId)}
          className="inline-flex items-center gap-1.5 rounded-md border border-[var(--rl-border-strong)] bg-slate-800/80 px-3 py-1 text-xs font-medium text-slate-200 hover:bg-slate-700 hover:text-white transition"
        >
          <Save className="w-3.5 h-3.5 text-[var(--rl-accent)]" />
          {activeTab.isDirty ? 'Save*' : 'Save'}
        </button>
      </div>

      {/* URL Command Bar */}
      <div className="px-4 py-2.5 border-b border-[var(--rl-border)] bg-[var(--rl-bg-canvas)]">
        <div className="flex items-center gap-2">
          <div className="flex flex-1 items-center rounded-lg border border-[var(--rl-border-strong)] bg-[var(--rl-bg-input)] focus-within:border-[var(--rl-accent)] overflow-hidden">
            {req.protocol === 'http' && (
              <select
                value={req.method}
                onChange={(e) => update({ method: e.target.value })}
                className={`bg-transparent px-3 py-2 font-mono text-xs font-bold border-r border-[var(--rl-border-strong)] focus:outline-none cursor-pointer ${methodBadgeColor(req.method)}`}
              >
                {HTTP_METHODS.map((m) => (
                  <option key={m} value={m} className="bg-[var(--rl-bg-input)] text-slate-200">
                    {m}
                  </option>
                ))}
              </select>
            )}
            {req.protocol !== 'http' && (
              <span className={`px-3 py-2 font-mono text-xs font-bold border-r border-[var(--rl-border-strong)] ${methodBadgeColor(req.method, req.protocol)}`}>
                {req.protocol.toUpperCase()}
              </span>
            )}
            <input
              type="text"
              value={req.url}
              onChange={(e) => update({ url: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (req.protocol === 'http' || req.protocol === 'graphql')) {
                  e.preventDefault();
                  onSend(activeTab.tabId);
                }
              }}
              placeholder="https://api.example.com/v1/resource or {{baseUrl}}/api/demo/items"
              className="flex-1 bg-transparent px-3 py-2 font-mono text-xs text-slate-100 placeholder-slate-500 focus:outline-none"
            />
          </div>

          {req.protocol === 'ws' ? (
            <button
              type="button"
              onClick={handleWsConnect}
              className={`inline-flex items-center gap-1.5 rounded-lg px-5 py-2 text-xs font-semibold text-white transition ${
                wsConnected ? 'bg-rose-600 hover:bg-rose-500' : 'bg-cyan-600 hover:bg-cyan-500'
              }`}
            >
              {wsConnected ? <Unplug className="w-3.5 h-3.5" /> : <Plug className="w-3.5 h-3.5" />}
              {wsConnected ? 'Disconnect' : 'Connect'}
            </button>
          ) : req.protocol === 'sse' ? (
            <button
              type="button"
              onClick={handleSseToggle}
              className={`inline-flex items-center gap-1.5 rounded-lg px-5 py-2 text-xs font-semibold text-white transition ${
                sseConnected ? 'bg-rose-600 hover:bg-rose-500' : 'bg-teal-600 hover:bg-teal-500'
              }`}
            >
              <Radio className="w-3.5 h-3.5" />
              {sseConnected ? 'Stop Stream' : 'Listen SSE'}
            </button>
          ) : (
            <button
              type="button"
              disabled={activeTab.isSending}
              onClick={() => onSend(activeTab.tabId)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--rl-accent)] px-5 py-2 text-xs font-bold text-[var(--rl-accent-fg)] hover:bg-[var(--rl-accent-hover)] shadow-[0_0_16px_var(--rl-accent-glow)] disabled:opacity-60 transition cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              {activeTab.isSending ? 'Sending...' : 'Send'}
            </button>
          )}
        </div>
        {req.url.includes('{{') && (
          <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-slate-400 font-mono truncate">
            <span className="rounded bg-[var(--rl-accent-soft)] px-1.5 py-0.5 text-[10px] text-[var(--rl-secondary)]">Resolved</span>
            <span className="truncate">{resolvedUrlPreview}</span>
          </div>
        )}
      </div>

      {/* Main Split Area: WebSocket / SSE Mode vs HTTP / GraphQL Split */}
      {req.protocol === 'ws' ? (
        <div className="flex-1 flex flex-col overflow-hidden p-4 gap-3">
          <div className="rounded-lg border border-[var(--rl-border)] bg-[var(--rl-bg-panel)] p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-200">Compose WebSocket Message</span>
              <button
                type="button"
                disabled={!wsConnected}
                onClick={handleWsSend}
                className="inline-flex items-center gap-1.5 rounded bg-cyan-600 px-3 py-1 text-xs font-semibold text-white hover:bg-cyan-500 disabled:opacity-40"
              >
                <Send className="w-3 h-3" /> Send Frame
              </button>
            </div>
            <textarea
              value={wsMessage}
              onChange={(e) => setWsMessage(e.target.value)}
              rows={3}
              className="w-full rounded border border-[var(--rl-border)] bg-[var(--rl-bg-canvas)] p-2.5 font-mono text-xs text-slate-200 focus:border-cyan-500 focus:outline-none"
            />
          </div>

          <div className="flex-1 flex flex-col rounded-lg border border-[var(--rl-border)] bg-[var(--rl-bg-panel)] overflow-hidden">
            <div className="flex items-center justify-between border-b border-[var(--rl-border)] px-3 py-2">
              <span className="text-xs font-semibold text-slate-300">
                Live Messages ({wsLog.length})
              </span>
              <button type="button" onClick={() => setWsLog([])} className="text-[11px] text-slate-400 hover:text-white">
                Clear
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-3 space-y-1.5 font-mono text-xs">
              {wsLog.length === 0 ? (
                <p className="text-slate-500 text-center py-8">Click Connect to open a live WebSocket session.</p>
              ) : (
                wsLog.map((m) => (
                  <div key={m.id} className="flex items-start gap-2 rounded bg-[var(--rl-bg-canvas)] px-2.5 py-1.5 border border-[var(--rl-border)]/80">
                    <span className={`shrink-0 font-bold text-[10px] px-1.5 py-0.5 rounded ${
                      m.dir === 'out' ? 'bg-amber-500/15 text-[var(--rl-secondary)]' : m.dir === 'in' ? 'bg-emerald-500/15 text-emerald-300' : 'bg-slate-700 text-slate-300'
                    }`}>
                      {m.dir === 'out' ? 'SENT' : m.dir === 'in' ? 'RECV' : 'SYS'}
                    </span>
                    <span className="text-slate-500 shrink-0 text-[10px] pt-0.5">{m.ts}</span>
                    <pre className="text-slate-200 whitespace-pre-wrap break-all flex-1">{m.data}</pre>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      ) : req.protocol === 'sse' ? (
        <div className="flex-1 flex flex-col overflow-hidden p-4">
          <div className="flex-1 flex flex-col rounded-lg border border-[var(--rl-border)] bg-[var(--rl-bg-panel)] overflow-hidden">
            <div className="flex items-center justify-between border-b border-[var(--rl-border)] px-3 py-2">
              <div className="flex items-center gap-2">
                <span className={`h-2 w-2 rounded-full ${sseConnected ? 'bg-teal-400 animate-pulse' : 'bg-slate-600'}`} />
                <span className="text-xs font-semibold text-slate-200">
                  Server-Sent Events Stream ({sseEvents.length} events)
                </span>
              </div>
              <button type="button" onClick={() => setSseEvents([])} className="text-[11px] text-slate-400 hover:text-white">
                Clear
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-3 space-y-2 font-mono text-xs">
              {sseEvents.length === 0 ? (
                <p className="text-slate-500 text-center py-10">
                  Click &quot;Listen SSE&quot; to subscribe to real-time server events (try <span className="text-teal-400">{'{{baseUrl}}/api/demo/sse'}</span>).
                </p>
              ) : (
                sseEvents.map((ev) => (
                  <div key={ev.id} className="rounded border border-[var(--rl-border)] bg-[var(--rl-bg-canvas)] p-2.5">
                    <div className="flex items-center justify-between text-[11px] mb-1">
                      <span className="rounded bg-teal-500/15 px-1.5 py-0.5 font-semibold text-teal-300">
                        event: {ev.event}
                      </span>
                      <span className="text-slate-500">{ev.ts}</span>
                    </div>
                    <pre className="text-slate-200 whitespace-pre-wrap break-all">{ev.data}</pre>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="flex-1 flex flex-col overflow-hidden">
          {/* Upper Pane: Request Config */}
          <div className="flex flex-col border-b border-[var(--rl-border)] h-[44%] min-h-[220px] overflow-hidden">
            <div className="flex items-center gap-1 border-b border-[var(--rl-border)]/90 px-4 bg-[var(--rl-bg-panel)]/60 overflow-x-auto">
              {[
                { id: 'params', label: `Params${req.params.length ? ` (${req.params.filter((p) => p.enabled).length})` : ''}` },
                { id: 'auth', label: `Auth${req.auth?.type && req.auth.type !== 'none' ? ' •' : ''}` },
                { id: 'headers', label: `Headers${req.headers.length ? ` (${req.headers.filter((h) => h.enabled).length})` : ''}` },
                { id: 'body', label: `Body${req.bodyMode !== 'none' ? ' •' : ''}` },
                { id: 'pre', label: `Pre-request${req.preRequestScript.trim() ? ' •' : ''}` },
                { id: 'tests', label: `Tests${req.testScript.trim() ? ' •' : ''}` },
                { id: 'code', label: 'Code Snippets' },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setReqTab(t.id as typeof reqTab)}
                  className={`px-3 py-2 text-xs font-medium border-b-2 transition whitespace-nowrap ${
                    reqTab === t.id
                      ? 'border-[var(--rl-accent)] text-white'
                      : 'border-transparent text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto p-4">
              {reqTab === 'params' && (
                <KeyValueEditor
                  items={req.params}
                  onChange={(params) => update({ params })}
                  keyPlaceholder="Query Param"
                  valuePlaceholder="Value (supports {{var}})"
                />
              )}

              {reqTab === 'headers' && (
                <KeyValueEditor
                  items={req.headers}
                  onChange={(headers) => update({ headers })}
                  keyPlaceholder="Header"
                  valuePlaceholder="Value"
                />
              )}

              {reqTab === 'auth' && (
                <div className="max-w-xl space-y-3">
                  <div>
                    <label className="block text-[11px] font-medium uppercase tracking-wider text-slate-400 mb-1">
                      Authorization Type
                    </label>
                    <select
                      value={req.auth?.type || 'none'}
                      onChange={(e) => updateAuth({ type: e.target.value as RequestAuth['type'] })}
                      className="w-full rounded-md border border-[var(--rl-border-strong)] bg-[var(--rl-bg-input)] px-3 py-2 text-xs text-slate-100 focus:border-[var(--rl-accent)] focus:outline-none"
                    >
                      <option value="inherit">Inherit auth from parent collection</option>
                      <option value="none">No Auth</option>
                      <option value="bearer">Bearer Token</option>
                      <option value="basic">Basic Auth</option>
                      <option value="apikey">API Key</option>
                      <option value="oauth2">OAuth 2.0 Access Token</option>
                    </select>
                  </div>

                  {req.auth?.type === 'bearer' && (
                    <div>
                      <label className="block text-xs text-slate-300 mb-1">Token</label>
                      <input
                        type="text"
                        value={req.auth.bearerToken || ''}
                        onChange={(e) => updateAuth({ bearerToken: e.target.value })}
                        placeholder="{{apiToken}}"
                        className="w-full rounded-md border border-[var(--rl-border-strong)] bg-[var(--rl-bg-input)] px-3 py-2 font-mono text-xs text-slate-100 focus:border-[var(--rl-accent)] focus:outline-none"
                      />
                    </div>
                  )}

                  {req.auth?.type === 'basic' && (
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs text-slate-300 mb-1">Username</label>
                        <input
                          type="text"
                          value={req.auth.basicUsername || ''}
                          onChange={(e) => updateAuth({ basicUsername: e.target.value })}
                          className="w-full rounded-md border border-[var(--rl-border-strong)] bg-[var(--rl-bg-input)] px-3 py-2 font-mono text-xs text-slate-100 focus:border-[var(--rl-accent)] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-300 mb-1">Password</label>
                        <input
                          type="password"
                          value={req.auth.basicPassword || ''}
                          onChange={(e) => updateAuth({ basicPassword: e.target.value })}
                          className="w-full rounded-md border border-[var(--rl-border-strong)] bg-[var(--rl-bg-input)] px-3 py-2 font-mono text-xs text-slate-100 focus:border-[var(--rl-accent)] focus:outline-none"
                        />
                      </div>
                    </div>
                  )}

                  {req.auth?.type === 'apikey' && (
                    <div className="grid grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs text-slate-300 mb-1">Key Name</label>
                        <input
                          type="text"
                          value={req.auth.apiKeyName || 'X-API-Key'}
                          onChange={(e) => updateAuth({ apiKeyName: e.target.value })}
                          className="w-full rounded-md border border-[var(--rl-border-strong)] bg-[var(--rl-bg-input)] px-3 py-2 font-mono text-xs text-slate-100 focus:border-[var(--rl-accent)] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-300 mb-1">Value</label>
                        <input
                          type="text"
                          value={req.auth.apiKeyValue || ''}
                          onChange={(e) => updateAuth({ apiKeyValue: e.target.value })}
                          className="w-full rounded-md border border-[var(--rl-border-strong)] bg-[var(--rl-bg-input)] px-3 py-2 font-mono text-xs text-slate-100 focus:border-[var(--rl-accent)] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-300 mb-1">Add to</label>
                        <select
                          value={req.auth.apiKeyIn || 'header'}
                          onChange={(e) => updateAuth({ apiKeyIn: e.target.value as 'header' | 'query' })}
                          className="w-full rounded-md border border-[var(--rl-border-strong)] bg-[var(--rl-bg-input)] px-3 py-2 text-xs text-slate-100 focus:border-[var(--rl-accent)] focus:outline-none"
                        >
                          <option value="header">Header</option>
                          <option value="query">Query Params</option>
                        </select>
                      </div>
                    </div>
                  )}

                  {req.auth?.type === 'oauth2' && (
                    <div className="grid grid-cols-3 gap-3">
                      <div className="col-span-2">
                        <label className="block text-xs text-slate-300 mb-1">Access Token</label>
                        <input
                          type="text"
                          value={req.auth.oauth2Token || ''}
                          onChange={(e) => updateAuth({ oauth2Token: e.target.value })}
                          placeholder="ya29.a0..."
                          className="w-full rounded-md border border-[var(--rl-border-strong)] bg-[var(--rl-bg-input)] px-3 py-2 font-mono text-xs text-slate-100 focus:border-[var(--rl-accent)] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-300 mb-1">Header Prefix</label>
                        <input
                          type="text"
                          value={req.auth.oauth2HeaderPrefix || 'Bearer'}
                          onChange={(e) => updateAuth({ oauth2HeaderPrefix: e.target.value })}
                          className="w-full rounded-md border border-[var(--rl-border-strong)] bg-[var(--rl-bg-input)] px-3 py-2 font-mono text-xs text-slate-100 focus:border-[var(--rl-accent)] focus:outline-none"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              {reqTab === 'body' && (
                <div className="space-y-3 h-full flex flex-col">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-3 text-xs">
                      {(['none', 'raw', 'graphql', 'urlencoded', 'form-data'] as const).map((mode) => (
                        <label key={mode} className="inline-flex items-center gap-1.5 cursor-pointer text-slate-300">
                          <input
                            type="radio"
                            name="bodyMode"
                            checked={req.bodyMode === mode}
                            onChange={() => update({ bodyMode: mode })}
                            className="accent-[var(--rl-accent)]"
                          />
                          {mode}
                        </label>
                      ))}
                    </div>

                    {req.bodyMode === 'raw' && (
                      <div className="flex items-center gap-2">
                        <select
                          value={req.bodyRawLang}
                          onChange={(e) => update({ bodyRawLang: e.target.value as ApiRequestItem['bodyRawLang'] })}
                          className="rounded border border-[var(--rl-border-strong)] bg-[var(--rl-bg-input)] px-2 py-1 text-xs text-[var(--rl-accent)] font-semibold focus:outline-none"
                        >
                          <option value="json">JSON</option>
                          <option value="xml">XML</option>
                          <option value="html">HTML</option>
                          <option value="text">Text</option>
                          <option value="javascript">JavaScript</option>
                        </select>
                        {req.bodyRawLang === 'json' && (
                          <button
                            type="button"
                            onClick={prettifyJsonBody}
                            className="inline-flex items-center gap-1 rounded bg-slate-800 px-2 py-1 text-[11px] text-slate-200 hover:bg-slate-700"
                          >
                            <Sparkles className="w-3 h-3 text-amber-400" /> Beautify
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {req.bodyMode === 'none' && (
                    <p className="text-xs text-slate-500 py-4">This request does not have a body.</p>
                  )}

                  {req.bodyMode === 'raw' && (
                    <textarea
                      value={req.bodyRaw}
                      onChange={(e) => update({ bodyRaw: e.target.value })}
                      rows={7}
                      spellCheck={false}
                      className="flex-1 w-full rounded-md border border-[var(--rl-border)] bg-[var(--rl-bg-input)] p-3 font-mono text-xs text-slate-100 focus:border-[var(--rl-accent)] focus:outline-none"
                    />
                  )}

                  {req.bodyMode === 'graphql' && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 flex-1">
                      <div className="flex flex-col">
                        <span className="text-[11px] text-slate-400 mb-1 font-medium">GraphQL Query</span>
                        <textarea
                          value={req.graphqlQuery}
                          onChange={(e) => update({ graphqlQuery: e.target.value })}
                          rows={6}
                          spellCheck={false}
                          className="flex-1 w-full rounded-md border border-[var(--rl-border)] bg-[var(--rl-bg-input)] p-2.5 font-mono text-xs text-pink-200 focus:border-[var(--rl-accent)] focus:outline-none"
                        />
                      </div>
                      <div className="flex flex-col">
                        <span className="text-[11px] text-slate-400 mb-1 font-medium">GraphQL Variables (JSON)</span>
                        <textarea
                          value={req.graphqlVariables}
                          onChange={(e) => update({ graphqlVariables: e.target.value })}
                          rows={6}
                          spellCheck={false}
                          className="flex-1 w-full rounded-md border border-[var(--rl-border)] bg-[var(--rl-bg-input)] p-2.5 font-mono text-xs text-slate-200 focus:border-[var(--rl-accent)] focus:outline-none"
                        />
                      </div>
                    </div>
                  )}

                  {req.bodyMode === 'urlencoded' && (
                    <KeyValueEditor
                      items={req.bodyUrlEncoded}
                      onChange={(bodyUrlEncoded) => update({ bodyUrlEncoded })}
                      keyPlaceholder="Field"
                      valuePlaceholder="Value"
                    />
                  )}

                  {req.bodyMode === 'form-data' && (
                    <KeyValueEditor
                      items={req.bodyFormData}
                      onChange={(bodyFormData) => update({ bodyFormData })}
                      keyPlaceholder="Form Key"
                      valuePlaceholder="Value"
                    />
                  )}
                </div>
              )}

              {reqTab === 'pre' && (
                <div className="flex flex-col md:flex-row gap-3 h-full">
                  <textarea
                    value={req.preRequestScript}
                    onChange={(e) => update({ preRequestScript: e.target.value })}
                    rows={7}
                    spellCheck={false}
                    placeholder="// Runs before the request is sent. Full pm.* API supported."
                    className="flex-1 rounded-md border border-[var(--rl-border)] bg-[var(--rl-bg-input)] p-3 font-mono text-xs text-emerald-200 focus:border-[var(--rl-accent)] focus:outline-none"
                  />
                  <div className="w-full md:w-48 shrink-0 space-y-1.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Snippets</p>
                    {PRE_SNIPPETS.map((s) => (
                      <button
                        key={s.label}
                        type="button"
                        onClick={() => update({ preRequestScript: `${req.preRequestScript ? req.preRequestScript + '\n' : ''}${s.code}` })}
                        className="w-full text-left rounded border border-[var(--rl-border)] bg-slate-900/70 px-2.5 py-1.5 text-xs text-slate-300 hover:border-[var(--rl-accent)] hover:text-white transition"
                      >
                        + {s.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {reqTab === 'tests' && (
                <div className="flex flex-col md:flex-row gap-3 h-full">
                  <textarea
                    value={req.testScript}
                    onChange={(e) => update({ testScript: e.target.value })}
                    rows={7}
                    spellCheck={false}
                    placeholder='// Runs after response arrives. Example:\npm.test("Status is 200", () => pm.response.to.have.status(200));'
                    className="flex-1 rounded-md border border-[var(--rl-border)] bg-[var(--rl-bg-input)] p-3 font-mono text-xs text-sky-200 focus:border-[var(--rl-accent)] focus:outline-none"
                  />
                  <div className="w-full md:w-52 shrink-0 space-y-1.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Test Snippets</p>
                    {TEST_SNIPPETS.map((s) => (
                      <button
                        key={s.label}
                        type="button"
                        onClick={() => update({ testScript: `${req.testScript ? req.testScript + '\n\n' : ''}${s.code}` })}
                        className="w-full text-left rounded border border-[var(--rl-border)] bg-slate-900/70 px-2.5 py-1.5 text-xs text-slate-300 hover:border-[var(--rl-accent)] hover:text-white transition"
                      >
                        + {s.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {reqTab === 'code' && (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap gap-1">
                      {CODE_LANGS.map((l) => (
                        <button
                          key={l.id}
                          type="button"
                          onClick={() => setCodeLang(l.id)}
                          className={`rounded px-2.5 py-1 text-xs font-medium transition ${
                            codeLang === l.id
                              ? 'bg-[var(--rl-accent)] text-[var(--rl-accent-fg)] font-bold'
                              : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700'
                          }`}
                        >
                          {l.label}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => copyText(codeSnippet, 'code')}
                      className="inline-flex items-center gap-1 rounded bg-slate-800 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-700"
                    >
                      {copiedKey === 'code' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiedKey === 'code' ? 'Copied' : 'Copy Code'}
                    </button>
                  </div>
                  <pre className="rounded-md border border-[var(--rl-border)] bg-[var(--rl-bg-input)] p-3 font-mono text-xs text-slate-200 overflow-x-auto whitespace-pre-wrap">
                    {codeSnippet}
                  </pre>
                </div>
              )}
            </div>
          </div>

          {/* Lower Pane: Response Inspector */}
          <div className="flex-1 flex flex-col overflow-hidden bg-[var(--rl-bg-deep)]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--rl-border)] px-4 py-1.5 bg-[var(--rl-bg-panel)]">
              <div className="flex items-center gap-1 overflow-x-auto">
                {[
                  { id: 'pretty', label: 'Pretty' },
                  { id: 'raw', label: 'Raw' },
                  { id: 'preview', label: 'Preview' },
                  { id: 'headers', label: `Headers (${Object.keys(resp?.headers || {}).length})` },
                  { id: 'cookies', label: `Cookies (${resp?.cookies?.length || 0})` },
                  {
                    id: 'tests',
                    label: `Tests (${passedCount}/${(resp?.testResults?.length || 0)})`,
                  },
                  { id: 'console', label: `Console (${resp?.consoleLogs?.length || 0})` },
                ].map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setResTab(t.id as typeof resTab)}
                    className={`px-2.5 py-1.5 text-xs font-medium border-b-2 transition whitespace-nowrap ${
                      resTab === t.id
                        ? 'border-[var(--rl-accent)] text-white'
                        : 'border-transparent text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {resp && (
                <div className="flex items-center gap-3 text-xs font-mono">
                  <span
                    className={`rounded px-2 py-0.5 font-bold ${
                      resp.error
                        ? 'bg-rose-500/20 text-rose-300'
                        : resp.status >= 200 && resp.status < 300
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : resp.status >= 300 && resp.status < 400
                        ? 'bg-sky-500/20 text-sky-300'
                        : 'bg-rose-500/20 text-rose-300'
                    }`}
                  >
                    {resp.error ? 'ERROR' : `${resp.status} ${resp.statusText}`}
                  </span>
                  <span
                    className="inline-flex items-center gap-1 text-slate-300"
                    title={resp.timing ? `TTFB: ${resp.timing.ttfbMs}ms | Download: ${resp.timing.downloadMs}ms` : ''}
                  >
                    <Clock className="w-3.5 h-3.5 text-slate-500" />
                    {resp.durationMs} ms
                  </span>
                  <span className="inline-flex items-center gap-1 text-slate-300">
                    <HardDrive className="w-3.5 h-3.5 text-slate-500" />
                    {formatBytes(resp.sizeBytes)}
                  </span>
                  <button
                    type="button"
                    onClick={() => copyText(prettyBody, 'resp')}
                    className="p-1 text-slate-400 hover:text-white"
                    title="Copy response body"
                  >
                    {copiedKey === 'resp' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const blob = new Blob([resp.body || ''], { type: resp.contentType || 'text/plain' });
                      const a = document.createElement('a');
                      a.href = URL.createObjectURL(blob);
                      a.download = `response-${Date.now()}.json`;
                      a.click();
                    }}
                    className="p-1 text-slate-400 hover:text-white"
                    title="Download response"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>

            <div className="flex-1 overflow-y-auto p-4">
              {!resp ? (
                <div className="h-full flex flex-col items-center justify-center text-slate-500 gap-2">
                  <Code2 className="w-8 h-8 text-slate-700" />
                  <p className="text-xs">Hit <span className="font-semibold text-slate-300">Send</span> (or <kbd className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px]">Ctrl+Enter</kbd>) to execute the request.</p>
                </div>
              ) : resp.error ? (
                <div className="rounded-lg border border-rose-500/40 bg-rose-950/30 p-4 text-xs text-rose-200">
                  <p className="font-semibold mb-1">Request Failed</p>
                  <p className="font-mono">{resp.error}</p>
                </div>
              ) : resTab === 'pretty' ? (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="relative w-64">
                      <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1.5" />
                      <input
                        type="text"
                        value={responseSearch}
                        onChange={(e) => setResponseSearch(e.target.value)}
                        placeholder="Filter lines in response..."
                        className="w-full rounded border border-[var(--rl-border)] bg-[var(--rl-bg-panel)] pl-8 pr-2 py-1 text-xs text-slate-200 focus:border-[var(--rl-accent)] focus:outline-none"
                      />
                    </div>
                    {resp.timing && (
                      <div className="flex items-center gap-3 text-[11px] font-mono text-slate-400">
                        <span>TTFB: <strong className="text-sky-400">{resp.timing.ttfbMs}ms</strong></span>
                        <span>Transfer: <strong className="text-emerald-400">{resp.timing.downloadMs}ms</strong></span>
                      </div>
                    )}
                  </div>
                  <pre className="rounded-md border border-[var(--rl-border)]/90 bg-[var(--rl-bg-canvas)] p-3 font-mono text-xs text-emerald-200/95 overflow-x-auto whitespace-pre-wrap break-words leading-relaxed">
                    {filteredPrettyBody}
                  </pre>
                </div>
              ) : resTab === 'raw' ? (
                <pre className="rounded-md border border-[var(--rl-border)] bg-[var(--rl-bg-canvas)] p-3 font-mono text-xs text-slate-200 overflow-x-auto whitespace-pre-wrap break-all">
                  {resp.body}
                </pre>
              ) : resTab === 'preview' ? (
                resp.isBinary && resp.contentType?.startsWith('image/') ? (
                  <img
                    src={`data:${resp.contentType};base64,${resp.body}`}
                    alt="Response preview"
                    className="max-h-full rounded border border-[var(--rl-border)]"
                  />
                ) : (
                  <iframe
                    title="Response HTML Preview"
                    sandbox=""
                    srcDoc={resp.body}
                    className="w-full h-full min-h-[220px] rounded border border-[var(--rl-border)] bg-white"
                  />
                )
              ) : resTab === 'headers' ? (
                <div className="rounded-md border border-[var(--rl-border)] overflow-hidden">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-[var(--rl-border)] bg-slate-900/70 text-left text-slate-400">
                        <th className="px-3 py-2 font-medium">Header</th>
                        <th className="px-3 py-2 font-medium">Value</th>
                      </tr>
                    </thead>
                    <tbody className="font-mono">
                      {Object.entries(resp.headers || {}).map(([k, v]) => (
                        <tr key={k} className="border-b border-[var(--rl-border)]/70">
                          <td className="px-3 py-1.5 text-sky-300">{k}</td>
                          <td className="px-3 py-1.5 text-slate-200 break-all">{v}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : resTab === 'cookies' ? (
                resp.cookies?.length ? (
                  <div className="space-y-2 font-mono text-xs">
                    {resp.cookies.map((c, idx) => (
                      <div key={idx} className="rounded border border-[var(--rl-border)] bg-[var(--rl-bg-canvas)] p-2.5 text-slate-200">
                        {c}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">No Set-Cookie headers returned by this endpoint.</p>
                )
              ) : resTab === 'tests' ? (
                <div className="space-y-2">
                  {resp.scriptError && (
                    <div className="rounded border border-rose-500/40 bg-rose-950/30 p-2.5 text-xs text-rose-300 font-mono">
                      Script Runtime Error: {resp.scriptError}
                    </div>
                  )}
                  {!resp.testResults?.length ? (
                    <p className="text-xs text-slate-500">No test assertions executed. Add tests in the Tests tab.</p>
                  ) : (
                    <>
                      <div className="flex items-center gap-3 text-xs mb-2">
                        <span className="rounded bg-emerald-500/15 px-2 py-0.5 font-semibold text-emerald-300">
                          {passedCount} Passed
                        </span>
                        {failedCount > 0 && (
                          <span className="rounded bg-rose-500/15 px-2 py-0.5 font-semibold text-rose-300">
                            {failedCount} Failed
                          </span>
                        )}
                      </div>
                      {resp.testResults.map((t, i) => (
                        <div
                          key={i}
                          className={`flex items-start gap-2.5 rounded-md border p-2.5 text-xs ${
                            t.passed
                              ? 'border-emerald-500/30 bg-emerald-950/20 text-emerald-200'
                              : 'border-rose-500/40 bg-rose-950/25 text-rose-200'
                          }`}
                        >
                          {t.passed ? <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" /> : <XCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />}
                          <div className="flex-1">
                            <p className="font-semibold">{t.name}</p>
                            {t.error && <p className="mt-0.5 font-mono text-[11px] text-rose-300">{t.error}</p>}
                          </div>
                          <span className="font-mono text-[10px] text-slate-500">{t.durationMs}ms</span>
                        </div>
                      ))}
                    </>
                  )}
                </div>
              ) : (
                <div className="space-y-1.5 font-mono text-xs">
                  {!resp.consoleLogs?.length ? (
                    <p className="text-slate-500 flex items-center gap-1.5">
                      <Terminal className="w-3.5 h-3.5" /> No console output from scripts.
                    </p>
                  ) : (
                    resp.consoleLogs.map((l, i) => (
                      <div key={i} className="rounded bg-[var(--rl-bg-canvas)] border border-[var(--rl-border)]/80 px-2.5 py-1.5 text-slate-300">
                        <span className="text-slate-500 mr-2">[{l.level}]</span>
                        {l.message}
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
