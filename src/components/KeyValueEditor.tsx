import React, { useState } from 'react';
import { Eye, EyeOff, Plus, Trash2, Code2, Table2 } from 'lucide-react';
import type { KeyValueItem } from '../types';

interface Props {
  items: KeyValueItem[];
  onChange: (next: KeyValueItem[]) => void;
  keyPlaceholder?: string;
  valuePlaceholder?: string;
  allowSecret?: boolean;
  allowBulk?: boolean;
}

export const KeyValueEditor: React.FC<Props> = ({
  items,
  onChange,
  keyPlaceholder = 'Key',
  valuePlaceholder = 'Value',
  allowSecret = false,
  allowBulk = true,
}) => {
  const [bulkMode, setBulkMode] = useState(false);
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});

  const updateRow = (index: number, patch: Partial<KeyValueItem>) => {
    const next = items.map((row, idx) => (idx === index ? { ...row, ...patch } : row));
    onChange(next);
  };

  const addRow = () => {
    onChange([
      ...items,
      {
        id: `kv_${Math.random().toString(36).slice(2, 9)}`,
        key: '',
        value: '',
        enabled: true,
        secret: false,
      },
    ]);
  };

  const removeRow = (index: number) => {
    onChange(items.filter((_, idx) => idx !== index));
  };

  const bulkText = items
    .map((i) => `${i.enabled ? '' : '//'}${i.key}:${i.value}`)
    .join('\n');

  const handleBulkChange = (text: string) => {
    const lines = text.split('\n');
    const parsed: KeyValueItem[] = [];
    for (const line of lines) {
      if (!line.trim()) continue;
      const disabled = line.startsWith('//');
      const clean = disabled ? line.slice(2) : line;
      const idx = clean.indexOf(':');
      const key = idx >= 0 ? clean.slice(0, idx).trim() : clean.trim();
      const value = idx >= 0 ? clean.slice(idx + 1).trim() : '';
      parsed.push({
        id: `kv_${Math.random().toString(36).slice(2, 9)}`,
        key,
        value,
        enabled: !disabled,
        secret: false,
      });
    }
    onChange(parsed);
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
          {items.filter((i) => i.enabled && i.key).length} active entries
        </span>
        <div className="flex items-center gap-2">
          {allowBulk && (
            <button
              type="button"
              onClick={() => setBulkMode((b) => !b)}
              className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs text-slate-300 hover:bg-slate-800 hover:text-white transition"
            >
              {bulkMode ? <Table2 className="w-3.5 h-3.5" /> : <Code2 className="w-3.5 h-3.5" />}
              {bulkMode ? 'Key-Value Edit' : 'Bulk Edit'}
            </button>
          )}
          {!bulkMode && (
            <button
              type="button"
              onClick={addRow}
              className="inline-flex items-center gap-1 rounded bg-slate-800/90 px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-slate-700 transition"
            >
              <Plus className="w-3.5 h-3.5" /> Add Row
            </button>
          )}
        </div>
      </div>

      {bulkMode ? (
        <textarea
          value={bulkText}
          onChange={(e) => handleBulkChange(e.target.value)}
          rows={6}
          placeholder="key:value (prefix with // to disable)"
          className="w-full rounded-md border border-[var(--rl-border-strong)] bg-[var(--rl-bg-canvas)] p-2.5 font-mono text-xs text-slate-200 focus:border-[var(--rl-accent)] focus:outline-none"
        />
      ) : (
        <div className="overflow-hidden rounded-md border border-[var(--rl-border)] bg-[var(--rl-bg-canvas)]">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="border-b border-[var(--rl-border)] bg-slate-900/60 text-left text-[11px] uppercase tracking-wider text-slate-400">
                <th className="w-8 px-2 py-1.5 text-center">On</th>
                <th className="px-2 py-1.5">{keyPlaceholder}</th>
                <th className="px-2 py-1.5">{valuePlaceholder}</th>
                {allowSecret && <th className="w-16 px-2 py-1.5 text-center">Secret</th>}
                <th className="w-9 px-2 py-1.5" />
              </tr>
            </thead>
            <tbody>
              {items.length === 0 ? (
                <tr>
                  <td colSpan={allowSecret ? 5 : 4} className="px-3 py-5 text-center text-slate-500">
                    No entries yet.{' '}
                    <button type="button" onClick={addRow} className="text-[var(--rl-accent)] hover:underline">
                      Add one
                    </button>
                  </td>
                </tr>
              ) : (
                items.map((row, idx) => (
                  <tr key={row.id || idx} className="border-b border-[var(--rl-border)]/80 last:border-b-0 hover:bg-slate-900/40">
                    <td className="px-2 py-1 text-center">
                      <input
                        type="checkbox"
                        checked={row.enabled !== false}
                        onChange={(e) => updateRow(idx, { enabled: e.target.checked })}
                        className="h-3.5 w-3.5 accent-[var(--rl-accent)] rounded cursor-pointer"
                      />
                    </td>
                    <td className="px-1 py-1">
                      <input
                        type="text"
                        value={row.key}
                        onChange={(e) => updateRow(idx, { key: e.target.value })}
                        placeholder={keyPlaceholder}
                        className="w-full rounded bg-transparent px-2 py-1 font-mono text-xs text-slate-200 placeholder-slate-600 focus:bg-slate-900 focus:outline-none"
                      />
                    </td>
                    <td className="px-1 py-1">
                      <div className="flex items-center gap-1">
                        <input
                          type={row.secret && !revealed[row.id] ? 'password' : 'text'}
                          value={row.value}
                          onChange={(e) => updateRow(idx, { value: e.target.value })}
                          placeholder={valuePlaceholder}
                          className="w-full rounded bg-transparent px-2 py-1 font-mono text-xs text-slate-200 placeholder-slate-600 focus:bg-slate-900 focus:outline-none"
                        />
                        {row.secret && (
                          <button
                            type="button"
                            onClick={() => setRevealed((r) => ({ ...r, [row.id]: !r[row.id] }))}
                            className="p-1 text-slate-500 hover:text-slate-300"
                            title={revealed[row.id] ? 'Hide secret' : 'Reveal secret'}
                          >
                            {revealed[row.id] ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          </button>
                        )}
                      </div>
                    </td>
                    {allowSecret && (
                      <td className="px-2 py-1 text-center">
                        <input
                          type="checkbox"
                          checked={Boolean(row.secret)}
                          onChange={(e) => updateRow(idx, { secret: e.target.checked })}
                          className="h-3.5 w-3.5 accent-amber-500 rounded cursor-pointer"
                          title="Mask value as secret"
                        />
                      </td>
                    )}
                    <td className="px-1 py-1 text-center">
                      <button
                        type="button"
                        onClick={() => removeRow(idx)}
                        className="p-1 text-slate-500 hover:text-rose-400 transition"
                        title="Remove row"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
