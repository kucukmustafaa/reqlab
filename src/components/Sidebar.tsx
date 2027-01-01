import React, { useState } from 'react';
import {
  Folder,
  FolderOpen,
  Layers,
  Play,
  Server,
  Activity,
  GitBranch,
  Workflow,
  BookOpen,
  History,
  Plus,
  Search,
  Trash2,
  ChevronRight,
  ChevronDown,
  FolderPlus,
  FilePlus2,
  Variable,
  Download,
} from 'lucide-react';
import type {
  ActiveSection,
  ApiCollectionDoc,
  ApiRequestItem,
  CollectionNode,
  HistoryEntryDoc,
} from '../types';

export function methodBadgeColor(method: string, protocol?: string): string {
  if (protocol === 'graphql') return 'text-pink-400';
  if (protocol === 'ws') return 'text-cyan-400';
  if (protocol === 'sse') return 'text-teal-400';
  switch (method.toUpperCase()) {
    case 'GET': return 'text-emerald-400';
    case 'POST': return 'text-amber-400';
    case 'PUT': return 'text-sky-400';
    case 'PATCH': return 'text-violet-400';
    case 'DELETE': return 'text-rose-400';
    default: return 'text-slate-400';
  }
}

export function methodShortLabel(method: string, protocol?: string): string {
  if (protocol === 'graphql') return 'GQL';
  if (protocol === 'ws') return 'WS';
  if (protocol === 'sse') return 'SSE';
  if (method === 'DELETE') return 'DEL';
  if (method === 'OPTIONS') return 'OPT';
  return method.slice(0, 4).toUpperCase();
}

interface SidebarProps {
  activeSection: ActiveSection;
  onSelectSection: (s: ActiveSection) => void;
  collections: ApiCollectionDoc[];
  activeRequestId: string | null;
  history: HistoryEntryDoc[];
  onOpenRequest: (collectionId: string, req: ApiRequestItem) => void;
  onCreateCollection: () => void;
  onAddRequest: (collectionId: string, folderId?: string) => void;
  onAddFolder: (collectionId: string) => void;
  onDeleteCollection: (collectionId: string) => void;
  onDeleteNode: (collectionId: string, nodeId: string) => void;
  onExportCollection: (col: ApiCollectionDoc) => void;
  onOpenHistoryEntry: (entry: HistoryEntryDoc) => void;
  onClearHistory: () => void;
}

const NAV_ITEMS: Array<{ id: ActiveSection; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'collections', label: 'Collections', icon: Layers },
  { id: 'environments', label: 'Envs & Vault', icon: Variable },
  { id: 'runner', label: 'Runner', icon: Play },
  { id: 'mocks', label: 'Mocks', icon: Server },
  { id: 'monitors', label: 'Monitors', icon: Activity },
  { id: 'versions', label: 'Versions', icon: GitBranch },
  { id: 'pipelines', label: 'CI / CLI', icon: Workflow },
  { id: 'docs', label: 'API Docs', icon: BookOpen },
  { id: 'history', label: 'History', icon: History },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeSection,
  onSelectSection,
  collections,
  activeRequestId,
  history,
  onOpenRequest,
  onCreateCollection,
  onAddRequest,
  onAddFolder,
  onDeleteCollection,
  onDeleteNode,
  onExportCollection,
  onOpenHistoryEntry,
  onClearHistory,
}) => {
  const [search, setSearch] = useState('');
  const [expanded, setExpanded] = useState<Record<string, boolean>>({
    'starter-col': true,
    'starter-fld-rest': true,
    'starter-fld-realtime': true,
  });

  const toggle = (id: string) => setExpanded((e) => ({ ...e, [id]: !e[id] }));

  const matchesSearch = (node: CollectionNode, q: string): boolean => {
    if (!q) return true;
    const lower = q.toLowerCase();
    if (node.name.toLowerCase().includes(lower)) return true;
    if (node.kind === 'request' && node.url.toLowerCase().includes(lower)) return true;
    if (node.kind === 'folder') return node.items.some((child) => matchesSearch(child, q));
    return false;
  };

  const renderNode = (colId: string, node: CollectionNode, depth = 0) => {
    if (!matchesSearch(node, search)) return null;

    if (node.kind === 'folder') {
      const isOpen = expanded[node.id] ?? true;
      return (
        <div key={node.id}>
          <div
            className="group flex items-center justify-between rounded px-2 py-1 text-xs text-slate-300 hover:bg-slate-800/70 cursor-pointer"
            style={{ paddingLeft: `${depth * 12 + 8}px` }}
            onClick={() => toggle(node.id)}
          >
            <div className="flex items-center gap-1.5 min-w-0">
              {isOpen ? <ChevronDown className="w-3.5 h-3.5 text-slate-500 shrink-0" /> : <ChevronRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />}
              {isOpen ? <FolderOpen className="w-3.5 h-3.5 text-amber-400/90 shrink-0" /> : <Folder className="w-3.5 h-3.5 text-amber-400/90 shrink-0" />}
              <span className="truncate font-medium">{node.name}</span>
            </div>
            <div className="hidden group-hover:flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); onAddRequest(colId, node.id); }}
                className="p-0.5 text-slate-400 hover:text-white"
                title="Add request in folder"
              >
                <FilePlus2 className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); onDeleteNode(colId, node.id); }}
                className="p-0.5 text-slate-400 hover:text-rose-400"
                title="Delete folder"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          </div>
          {isOpen && node.items.map((child) => renderNode(colId, child, depth + 1))}
        </div>
      );
    }

    const isActive = activeRequestId === node.id;
    return (
      <div
        key={node.id}
        onClick={() => onOpenRequest(colId, node)}
        className={`group flex items-center justify-between rounded px-2 py-1.5 text-xs cursor-pointer transition ${
          isActive
            ? 'bg-[var(--rl-accent-soft)] text-white border-l-2 border-[var(--rl-accent)]'
            : 'text-slate-300 hover:bg-slate-800/60'
        }`}
        style={{ paddingLeft: `${depth * 12 + 12}px` }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className={`font-mono text-[10px] font-bold w-8 shrink-0 ${methodBadgeColor(node.method, node.protocol)}`}>
            {methodShortLabel(node.method, node.protocol)}
          </span>
          <span className="truncate">{node.name}</span>
        </div>
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); onDeleteNode(colId, node.id); }}
          className="hidden group-hover:block p-0.5 text-slate-500 hover:text-rose-400 shrink-0"
          title="Delete request"
        >
          <Trash2 className="w-3 h-3" />
        </button>
      </div>
    );
  };

  return (
    <aside className="flex h-full shrink-0 border-r border-[var(--rl-border)] bg-[var(--rl-bg-panel)]">
      {/* Left Activity Rail */}
      <nav className="flex w-[64px] flex-col items-center gap-1 border-r border-[var(--rl-border)] bg-[var(--rl-bg-deep)] py-2">
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
          const active = activeSection === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectSection(id)}
              className={`group relative flex w-[54px] flex-col items-center gap-1 rounded-md py-2 text-[10px] font-medium transition ${
                active
                  ? 'bg-[var(--rl-accent-soft)] text-[var(--rl-accent)]'
                  : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-200'
              }`}
              title={label}
            >
              {active && <span className="absolute left-0 top-1.5 bottom-1.5 w-[2.5px] rounded-r bg-[var(--rl-accent)]" />}
              <Icon className="w-4 h-4" />
              <span className="leading-none truncate max-w-[50px]">{label}</span>
            </button>
          );
        })}
      </nav>

      {/* Secondary Panel (Collections Tree or History) */}
      {(activeSection === 'collections' || activeSection === 'history') && (
        <div className="flex w-[264px] flex-col overflow-hidden">
          {activeSection === 'collections' ? (
            <>
              <div className="flex items-center justify-between border-b border-[var(--rl-border)] px-3 py-2.5">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">Collections</span>
                <button
                  type="button"
                  onClick={onCreateCollection}
                  className="inline-flex items-center gap-1 rounded bg-[var(--rl-accent)] px-2 py-1 text-[11px] font-bold text-[var(--rl-accent-fg)] hover:bg-[var(--rl-accent-hover)] transition"
                >
                  <Plus className="w-3 h-3" /> New
                </button>
              </div>
              <div className="p-2 border-b border-[var(--rl-border)]/80">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-2" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Filter collections & endpoints..."
                    className="w-full rounded-md border border-[var(--rl-border)] bg-[var(--rl-bg-canvas)] pl-8 pr-2.5 py-1.5 text-xs text-slate-200 placeholder-slate-500 focus:border-[var(--rl-accent)] focus:outline-none"
                  />
                </div>
              </div>
              <div className="flex-1 overflow-y-auto p-2 space-y-2">
                {collections.map((col) => {
                  const isOpen = expanded[col.id] ?? true;
                  return (
                    <div key={col.id} className="rounded-md border border-[var(--rl-border)]/80 bg-[var(--rl-bg-canvas)]/60">
                      <div
                        className="group flex items-center justify-between px-2 py-2 cursor-pointer hover:bg-slate-800/50 rounded-t-md"
                        onClick={() => toggle(col.id)}
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          {isOpen ? <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" /> : <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />}
                          <span className="truncate text-xs font-semibold text-slate-100">{col.name}</span>
                          <span className="rounded bg-slate-800 px-1 py-0.5 font-mono text-[9px] text-slate-400 shrink-0">
                            v{col.version}
                          </span>
                        </div>
                        <div className="hidden group-hover:flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); onAddRequest(col.id); }}
                            className="p-1 text-slate-400 hover:text-white"
                            title="Add Request"
                          >
                            <FilePlus2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); onAddFolder(col.id); }}
                            className="p-1 text-slate-400 hover:text-white"
                            title="Add Folder"
                          >
                            <FolderPlus className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); onExportCollection(col); }}
                            className="p-1 text-slate-400 hover:text-sky-400"
                            title="Export Postman v2.1 JSON"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); onDeleteCollection(col.id); }}
                            className="p-1 text-slate-400 hover:text-rose-400"
                            title="Delete Collection"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                      {isOpen && (
                        <div className="pb-1.5 px-1 space-y-0.5">
                          {col.items.length === 0 ? (
                            <p className="px-3 py-2 text-[11px] text-slate-500">Empty collection</p>
                          ) : (
                            col.items.map((node) => renderNode(col.id, node, 0))
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            <>
              <div className="flex items-center justify-between border-b border-[var(--rl-border)] px-3 py-2.5">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">History</span>
                {history.length > 0 && (
                  <button
                    type="button"
                    onClick={onClearHistory}
                    className="text-[11px] text-slate-400 hover:text-rose-400 transition"
                  >
                    Clear
                  </button>
                )}
              </div>
              <div className="flex-1 overflow-y-auto p-2 space-y-1">
                {history.length === 0 ? (
                  <div className="px-3 py-8 text-center text-xs text-slate-500">
                    Send requests to build your live execution history.
                  </div>
                ) : (
                  history.map((h) => (
                    <button
                      key={h.id}
                      type="button"
                      onClick={() => onOpenHistoryEntry(h)}
                      className="w-full text-left rounded-md border border-[var(--rl-border)]/70 bg-[var(--rl-bg-canvas)]/70 p-2 hover:border-[var(--rl-border-strong)] hover:bg-slate-800/50 transition"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className={`font-mono text-[10px] font-bold ${methodBadgeColor(h.method)}`}>
                          {h.method}
                        </span>
                        <span
                          className={`font-mono text-[10px] px-1.5 py-0.5 rounded ${
                            h.status >= 200 && h.status < 300
                              ? 'bg-emerald-500/15 text-emerald-400'
                              : h.status >= 400
                              ? 'bg-rose-500/15 text-rose-400'
                              : 'bg-amber-500/15 text-amber-400'
                          }`}
                        >
                          {h.status || 'ERR'} · {h.durationMs}ms
                        </span>
                      </div>
                      <p className="mt-1 truncate font-mono text-[11px] text-slate-300">{h.url}</p>
                      <p className="mt-0.5 text-[10px] text-slate-500">
                        {new Date(h.createdAt).toLocaleTimeString()}
                      </p>
                    </button>
                  ))
                )}
              </div>
            </>
          )}
        </div>
      )}
    </aside>
  );
};
