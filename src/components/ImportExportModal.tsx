import React, { useState } from 'react';
import { X, Upload, Terminal, FileJson, FileCode2 } from 'lucide-react';
import { importPostmanV21, importOpenApi, parseCurl } from '../../shared/importers.mjs';
import type { ApiCollectionDoc, ApiRequestItem } from '../types';

interface Props {
  open: boolean;
  onClose: () => void;
  onImportCollection: (parsed: Omit<ApiCollectionDoc, 'id' | 'ownerId' | 'workspaceId' | 'createdAt' | 'updatedAt' | 'isPublic'>) => void;
  onImportCurlRequest: (req: ApiRequestItem) => void;
}

export const ImportExportModal: React.FC<Props> = ({
  open,
  onClose,
  onImportCollection,
  onImportCurlRequest,
}) => {
  const [mode, setMode] = useState<'curl' | 'postman' | 'openapi'>('curl');
  const [rawInput, setRawInput] = useState('');
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setRawInput(String(reader.result || ''));
    reader.readAsText(file);
  };

  const handleImport = () => {
    setError(null);
    try {
      if (mode === 'curl') {
        const req = parseCurl(rawInput) as ApiRequestItem;
        onImportCurlRequest(req);
        setRawInput('');
        onClose();
      } else if (mode === 'postman') {
        const col = importPostmanV21(rawInput);
        onImportCollection(col);
        setRawInput('');
        onClose();
      } else {
        const col = importOpenApi(rawInput);
        onImportCollection(col);
        setRawInput('');
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to parse input');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="w-full max-w-2xl rounded-xl border border-[var(--rl-border)] bg-[var(--rl-bg-panel)] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-[var(--rl-border)] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Upload className="w-4 h-4 text-[var(--rl-accent)]" />
            <h2 className="text-sm font-semibold text-white">Import into ReqLab</h2>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="grid grid-cols-3 gap-2">
            {[
              { id: 'curl', label: 'cURL Command', icon: Terminal },
              { id: 'postman', label: 'Postman v2.1 JSON', icon: FileJson },
              { id: 'openapi', label: 'OpenAPI 3 / Swagger', icon: FileCode2 },
            ].map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => { setMode(id as typeof mode); setError(null); }}
                className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-xs font-semibold transition ${
                  mode === id
                    ? 'border-[var(--rl-accent)] bg-[var(--rl-accent-soft)] text-white'
                    : 'border-[var(--rl-border)] bg-[var(--rl-bg-canvas)] text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon className="w-4 h-4" /> {label}
              </button>
            ))}
          </div>

          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-400">
              {mode === 'curl'
                ? 'Paste any cURL command (headers, auth, JSON/form body supported)'
                : mode === 'postman'
                ? 'Paste or upload a Postman Collection v2.1 JSON file'
                : 'Paste or upload an OpenAPI 3.0 / Swagger 2.0 JSON or YAML spec'}
            </span>
            {mode !== 'curl' && (
              <label className="cursor-pointer rounded bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-slate-700">
                Upload File
                <input type="file" accept=".json,.yaml,.yml" onChange={handleFileUpload} className="hidden" />
              </label>
            )}
          </div>

          <textarea
            value={rawInput}
            onChange={(e) => setRawInput(e.target.value)}
            rows={10}
            spellCheck={false}
            placeholder={
              mode === 'curl'
                ? `curl -X POST 'https://api.example.com/v1/users' -H 'Authorization: Bearer mytoken' -H 'Content-Type: application/json' -d '{"name":"Ada"}'`
                : mode === 'postman'
                ? '{"info": {"name": "My API", "schema": "..."}, "item": [...]}'
                : 'openapi: 3.0.3\ninfo:\n  title: Petstore API\n  version: 1.0.0\npaths: ...'
            }
            className="w-full rounded-lg border border-[var(--rl-border)] bg-[var(--rl-bg-canvas)] p-3 font-mono text-xs text-slate-200 focus:border-[var(--rl-accent)] focus:outline-none"
          />

          {error && (
            <div className="rounded-md border border-rose-500/40 bg-rose-950/30 px-3 py-2 text-xs text-rose-300">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-[var(--rl-border-strong)] px-4 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!rawInput.trim()}
              onClick={handleImport}
              className="rounded-md bg-[var(--rl-accent)] px-5 py-1.5 text-xs font-bold text-[var(--rl-accent-fg)] hover:bg-[var(--rl-accent-hover)] disabled:opacity-50"
            >
              Import Now
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
